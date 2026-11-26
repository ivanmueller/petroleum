import type { Member, MemberRole, MemberStatus } from '@grain/domain';
import postgres from 'postgres';

// The accounts database (schema `app`): who is signed in, their organizations and roles, and
// the members an admin manages. The oil and gas data has its own connection (petroleum-db.ts).

export interface Membership {
  organizationId: string;
  organizationName: string;
  role: string;
}

/** The verified user a query runs as, and the request it belongs to (for the audit trail). */
export interface RequestContext {
  userId: string;
  requestId: string;
}

export type AddMemberResult =
  | { status: 'added'; id: string }
  | { status: 'forbidden' }
  /** No login has this email: it is created in the Supabase dashboard first. */
  | { status: 'no_account' }
  | { status: 'already_member' };

export interface MemberChanges {
  role?: MemberRole | undefined;
  status?: MemberStatus | undefined;
  /** null removes the name; undefined leaves it. */
  firstName?: string | null | undefined;
  lastName?: string | null | undefined;
}

export type UpdateMemberResult =
  | { status: 'saved' }
  | { status: 'not_found' }
  | { status: 'forbidden' }
  | { status: 'changed' }
  /** Admins change their own name, but not their own role or status. */
  | { status: 'self' };

export interface Database {
  memberships: (userId: string) => Promise<Membership[]>;
  /** The database's size in bytes (pg_database_size), for the switched-off wells job. */
  databaseSize: () => Promise<number>;
  isOrgAdmin: (ctx: RequestContext, organizationId: string) => Promise<boolean>;
  /** Sets a member's names (null removes one); false when not allowed or not a member. */
  setMemberNames: (
    ctx: RequestContext,
    organizationId: string,
    memberId: string,
    firstName: string | null,
    lastName: string | null,
  ) => Promise<boolean>;
  /** The organization's members for its admins; null when the user is not one. */
  listMembers: (ctx: RequestContext, organizationId: string) => Promise<Member[] | null>;
  addMember: (
    ctx: RequestContext,
    organizationId: string,
    email: string,
    role: MemberRole,
  ) => Promise<AddMemberResult>;
  updateMember: (
    ctx: RequestContext,
    organizationId: string,
    memberId: string,
    version: string,
    changes: MemberChanges,
  ) => Promise<UpdateMemberResult>;
  close: () => Promise<void>;
}

const VERSION_FORMAT = 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"';
const SAVED = { status: 'saved' } as const;
const NOT_FOUND = { status: 'not_found' } as const;
const CHANGED = { status: 'changed' } as const;

function isLocalHost(url: string): boolean {
  const { hostname } = new URL(url);
  return hostname === '127.0.0.1' || hostname === 'localhost';
}

/**
 * Driver settings for the API: no prepared statements (transaction pooler), one connection.
 * Through Hyperdrive the Worker talks to Cloudflare's own endpoint, and Hyperdrive makes the
 * verified TLS connection to the database, so the driver itself uses no TLS.
 */
export function connectionOptions(
  url: string,
  viaHyperdrive = false,
): postgres.Options<Record<string, never>> {
  return {
    prepare: false,
    max: 1,
    idle_timeout: 5,
    connect_timeout: 10,
    fetch_types: false,
    // verify-full checks the certificate chain and host name; postgres.js 'require' does not.
    ssl: viaHyperdrive || isLocalHost(url) ? false : 'verify-full',
  };
}

/**
 * Connects as `app_api` (docs/DECISIONS.md, database access model). Each call runs in a
 * transaction that first sets `app.user_id` (and `app.request_id` for the audit trail), so
 * row level security decides what is visible and writable. Uses the Supabase transaction
 * pooler, hence no prepared statements; TLS with certificate verification is required for
 * anything that is not local.
 */
export function postgresDatabase(url: string, options: { viaHyperdrive?: boolean } = {}): Database {
  return createDatabase(postgres(url, connectionOptions(url, options.viaHyperdrive)));
}

/** The Database over an existing connection; tests use it to inspect that connection. */
export function createDatabase(sql: postgres.Sql): Database {
  function asUser<T>(ctx: RequestContext, run: (tx: postgres.TransactionSql) => Promise<T>) {
    return sql.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${ctx.userId}, true),
                      set_config('app.request_id', ${ctx.requestId}, true)`;
      return run(tx);
    }) as Promise<T>;
  }

  return {
    async databaseSize() {
      const [row] = await sql<
        { size: string }[]
      >`select pg_database_size(current_database())::text as size`;
      return Number(row?.size ?? NaN);
    },

    async memberships(userId) {
      const rows = await sql.begin(async (tx) => {
        await tx`select set_config('app.user_id', ${userId}, true)`;
        return tx<{ organization_id: string; display_name: string; role: string }[]>`
          select o.id as organization_id, o.display_name, m.role::text as role
          from app.organization_members m
          join app.organizations o on o.id = m.organization_id
          where m.user_id = app.current_user_id() and m.status = 'active'
          order by o.display_name
        `;
      });
      return rows.map((row) => ({
        organizationId: row.organization_id,
        organizationName: row.display_name,
        role: row.role,
      }));
    },

    isOrgAdmin(ctx, organizationId) {
      return asUser(ctx, async (tx) => {
        const [row] = await tx<{ allowed: boolean }[]>`
          select app.is_org_admin(${organizationId}) as allowed`;
        return row?.allowed === true;
      });
    },

    setMemberNames(ctx, organizationId, memberId, firstName, lastName) {
      return asUser(ctx, async (tx) => {
        const [row] = await tx<{ saved: boolean }[]>`
          select app.set_member_name(${organizationId}, ${memberId}, ${firstName}, ${lastName})
            as saved`;
        return row?.saved === true;
      });
    },

    listMembers(ctx, organizationId) {
      return asUser(ctx, async (tx) => {
        const [check] = await tx<{ allowed: boolean }[]>`
          select app.is_org_admin(${organizationId}) as allowed`;
        if (check?.allowed !== true) return null;
        const rows = await tx<Omit<Member, 'isYou'>[]>`
          select id, user_id as "userId", email, first_name as "firstName",
                 last_name as "lastName", role::text as role, status::text as status,
                 joined_at as "joinedAt", version
          from app.member_directory(${organizationId})`;
        return rows.map((row) => ({
          ...row,
          joinedAt: row.joinedAt === null ? null : new Date(row.joinedAt).toISOString(),
          isYou: row.userId === ctx.userId,
        }));
      });
    },

    addMember(ctx, organizationId, email, role) {
      return asUser(ctx, async (tx): Promise<AddMemberResult> => {
        const [check] = await tx<{ allowed: boolean; login: string | null }[]>`
          select app.is_org_admin(${organizationId}) as allowed,
                 app.find_login(${organizationId}, ${email}) as login`;
        if (check?.allowed !== true) return { status: 'forbidden' };
        if (check.login === null) return { status: 'no_account' };
        const rows = await tx<{ id: string }[]>`
          insert into app.organization_members
            (organization_id, user_id, role, status, joined_at, created_by)
          values (${organizationId}, ${check.login}, ${role}::app.member_role, 'active', now(),
                  app.current_user_id())
          on conflict (organization_id, user_id) do nothing
          returning id`;
        const [added] = rows;
        return added ? { status: 'added', id: added.id } : { status: 'already_member' };
      });
    },

    updateMember(ctx, organizationId, memberId, version, changes) {
      return asUser(ctx, async (tx): Promise<UpdateMemberResult> => {
        const [check] = await tx<{ allowed: boolean }[]>`
          select app.is_org_admin(${organizationId}) as allowed`;
        if (check?.allowed !== true) return { status: 'forbidden' };
        const [member] = await tx<{ user_id: string; version: string }[]>`
          select user_id, to_char(updated_at at time zone 'UTC', ${VERSION_FORMAT}) as version
          from app.organization_members
          where id = ${memberId} and organization_id = ${organizationId}
          for no key update`;
        if (!member) return NOT_FOUND;
        if (member.version !== version) return CHANGED;
        const roleOrStatus = changes.role !== undefined || changes.status !== undefined;
        if (roleOrStatus && member.user_id === ctx.userId) return { status: 'self' };
        if (roleOrStatus) {
          await tx`
            update app.organization_members
            set role = coalesce(${changes.role ?? null}::app.member_role, role),
                status = coalesce(${changes.status ?? null}::app.member_status, status)
            where id = ${memberId} and organization_id = ${organizationId}`;
        }
        if (changes.firstName !== undefined || changes.lastName !== undefined) {
          const [names] = await tx<{ first_name: string | null; last_name: string | null }[]>`
            select first_name, last_name from app.member_directory(${organizationId})
            where id = ${memberId}`;
          await tx`
            select app.set_member_name(
              ${organizationId}, ${memberId},
              ${changes.firstName === undefined ? (names?.first_name ?? null) : changes.firstName},
              ${changes.lastName === undefined ? (names?.last_name ?? null) : changes.lastName})`;
        }
        return SAVED;
      });
    },

    close: () => sql.end({ timeout: 5 }),
  };
}

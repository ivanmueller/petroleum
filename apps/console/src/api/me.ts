// The console's one call to the Worker in F-456-4: who is signed in (`GET /api/v1/me`), as
// docs/contracts/map-workspace.md, section 2, describes it. The made-up records need no route.

export interface Organization {
  id: string;
  name: string;
  role: string;
}

export interface Me {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  mustChangePassword: boolean;
  organizations: Organization[];
}

/** What the account check found. Only `ok` lets anything be drawn. */
export type MeResult =
  | { kind: 'ok'; me: Me }
  | { kind: 'signed-out' }
  | { kind: 'second-factor' }
  | { kind: 'no-access' }
  | { kind: 'unavailable' };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStringOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string';

/** The `/me` answer, checked field by field; anything else is null. */
export function parseMe(body: unknown): Me | null {
  if (!isRecord(body)) return null;
  const { id, email, firstName, lastName, mustChangePassword, organizations } = body;
  if (typeof id !== 'string' || id === '') return null;
  if (!isStringOrNull(email) || !isStringOrNull(firstName) || !isStringOrNull(lastName))
    return null;
  if (typeof mustChangePassword !== 'boolean' || !Array.isArray(organizations)) return null;
  const orgs: Organization[] = [];
  for (const org of organizations) {
    if (!isRecord(org)) return null;
    if (typeof org.id !== 'string' || typeof org.name !== 'string' || typeof org.role !== 'string')
      return null;
    orgs.push({ id: org.id, name: org.name, role: org.role });
  }
  return { id, email, firstName, lastName, mustChangePassword, organizations: orgs };
}

/** The code of the Worker's error answer, or null. */
export async function errorCode(res: Response): Promise<string | null> {
  try {
    const body: unknown = await res.json();
    if (isRecord(body) && isRecord(body.error) && typeof body.error.code === 'string')
      return body.error.code;
  } catch {
    // Not JSON: no code.
  }
  return null;
}

/**
 * Asks the Worker who the token belongs to. Same address as the page, never cached. A 403 other
 * than `MFA_REQUIRED` is no access (the contract, section 2); a failure of any other kind says the
 * server could not be reached, and nothing is drawn.
 */
export async function fetchMe(
  accessToken: string,
  fetcher: typeof fetch = fetch,
): Promise<MeResult> {
  let res: Response;
  try {
    res = await fetcher('/api/v1/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
  } catch {
    return { kind: 'unavailable' };
  }
  if (res.status === 401) return { kind: 'signed-out' };
  if (res.status === 403)
    return (await errorCode(res)) === 'MFA_REQUIRED'
      ? { kind: 'second-factor' }
      : { kind: 'no-access' };
  if (!res.ok) return { kind: 'unavailable' };
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { kind: 'unavailable' };
  }
  const me = parseMe(body);
  return me ? { kind: 'ok', me } : { kind: 'unavailable' };
}

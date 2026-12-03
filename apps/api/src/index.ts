import { choosePasswordSchema, MIN_PASSWORD_LENGTH } from '@grain/domain';
import { Hono } from 'hono';

import { claudeClient, type ClaudeFactory } from './anthropic';
import { requireUser } from './auth';
import { postgresDatabase } from './db';
import { refreshAerLists } from './aer-lists';
import { LoginServiceError, secretKey, setOwnPassword } from './logins';
import { memberRoutes } from './members';
import { mapAskRoutes } from './map-ask';
import { petroleumReadyRoute, petroleumRoutes } from './petroleum';
import { postgresPetroleum, type PetroleumFactory } from './petroleum-db';
import { apiError, readJson, withDatabase, type ApiEnv, type DatabaseFactory } from './respond';

export type { ApiEnv, DatabaseFactory } from './respond';

export function createApp(
  openDatabase: DatabaseFactory,
  options: {
    claude?: ClaudeFactory;
    petroleum?: PetroleumFactory;
    /** How long /petroleum/ready reuses its answer (tests set 0). */
    petroleumReadyCacheMs?: number;
    /** How long /petroleum/ready waits for the database (tests set it short). */
    petroleumReadyDeadlineMs?: number;
    /** How long each oil and gas layer query may take (tests set it short). */
    petroleumLayersDeadlineMs?: number;
    /**
     * Tests only: the oil and gas map's layers from other services, off in the deployed Worker
     * (`AGENTS.md`, rule 10; F-433). Switching them on for real is its own governance change.
     */
    petroleumRemoteLayers?: boolean;
  } = {},
) {
  const claude = options.claude ?? claudeClient;
  const openPetroleum = options.petroleum ?? postgresPetroleum;
  const app = new Hono<ApiEnv>().basePath('/api/v1');

  // Every response carries a request id; writes record it in the audit trail.
  app.use('*', async (c, next) => {
    const requestId = crypto.randomUUID();
    c.set('requestId', requestId);
    c.header('X-Request-Id', requestId);
    await next();
  });

  // Errors no route handled. Only the error's type is logged: an error object can carry
  // configuration such as a connection string, and its message can echo request data.
  app.onError((error, c) => {
    console.error(`Unhandled ${error.name} in request ${c.get('requestId')}`);
    return apiError(c, 500, 'INTERNAL_ERROR', 'Something went wrong.');
  });

  // Public liveness probe. It reads nothing and returns no tenant or
  // environment data, so it needs no authentication.
  app.get('/health', (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json({ status: 'ok', service: 'api' });
  });

  // Public readiness of the oil and gas database (F-247), for the deploy's smoke test: reachable
  // and migrated, or not. It reads no data and returns no tenant or environment data.
  app.get(
    '/petroleum/ready',
    petroleumReadyRoute(
      openPetroleum,
      options.petroleumReadyCacheMs,
      options.petroleumReadyDeadlineMs,
    ),
  );

  // Everything registered after this line requires a signed-in user with MFA,
  // including unknown paths, so a new route cannot be left public by mistake.
  app.use('*', requireUser);

  app.get('/me', (c) => {
    const user = c.get('user');
    c.header('Cache-Control', 'no-store');
    return withDatabase(c, openDatabase, async (db) => {
      const organizations = await db.memberships(user.id);
      return c.json({
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        mustChangePassword: user.mustChangePassword,
        organizations: organizations.map((m) => ({
          id: m.organizationId,
          name: m.organizationName,
          role: m.role,
        })),
      });
    });
  });

  // The person's own password, replacing the temporary one their login was made with.
  app.post('/me/password', async (c) => {
    c.header('Cache-Control', 'no-store');
    const user = c.get('user');
    if (!user.mustChangePassword) {
      return apiError(c, 409, 'NOT_NEEDED', 'Your password is already your own.');
    }
    const key = secretKey(c.env);
    if (key === null) {
      return apiError(c, 503, 'LOGINS_NOT_CONFIGURED', 'Choosing a password is not set up yet.');
    }
    const body = await readJson(c, 2048);
    if (!body.ok) return body.response;
    const request = choosePasswordSchema.safeParse(body.value);
    if (!request.success) {
      return apiError(
        c,
        422,
        'VALIDATION_FAILED',
        `Choose a password of at least ${String(MIN_PASSWORD_LENGTH)} characters.`,
      );
    }
    try {
      const result = await setOwnPassword(c.env, key, user.id, request.data.password);
      return result === 'saved'
        ? c.json({ saved: true })
        : apiError(c, 422, 'WEAK_PASSWORD', 'Supabase refused this password. Choose a longer one.');
    } catch (error) {
      if (!(error instanceof LoginServiceError)) throw error;
      console.error(
        `Supabase Auth refused a password in request ${c.get('requestId')}: status=${String(error.status)}`,
      );
      return apiError(
        c,
        502,
        'LOGIN_SERVICE_FAILED',
        'The password could not be saved. Try again.',
      );
    }
  });

  app.route('/members', memberRoutes(openDatabase));
  // Ask the map (F-254 part 2): before /petroleum, whose routes do not answer it.
  app.route('/petroleum/ask', mapAskRoutes(openDatabase, openPetroleum, claude));
  app.route(
    '/petroleum',
    petroleumRoutes(
      openDatabase,
      openPetroleum,
      options.petroleumLayersDeadlineMs,
      options.petroleumRemoteLayers ?? false,
    ),
  );

  return app;
}

export const app = createApp(postgresDatabase);

export default {
  fetch: app.fetch,
  // The AER's daily licence and rig lists (F-243 part 1), on the one schedule of wrangler.jsonc,
  // twice a day since the switch-over (F-329-3).
  // Every transaction of the job takes the load lock and compares the applied migrations (F-329-2).
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(refreshAerLists(env, postgresPetroleum));
  },
} satisfies ExportedHandler<ApiEnv['Bindings']>;

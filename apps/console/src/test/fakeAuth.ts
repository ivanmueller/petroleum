import type { Session } from '@supabase/supabase-js';
import { vi } from 'vitest';

import type { AuthLike } from '../auth/access';

type Listener = (event: string, session: Session | null) => void;

/** A session for a made-up person; only the fields the console reads. */
export const session = (userId: string, token = `token-${userId}`) =>
  ({ access_token: token, user: { id: userId } }) as unknown as Session;

/** A stand-in for Supabase's auth client, driven by the test. */
export function fakeAuth(initial: { session: Session | null; level?: 'aal1' | 'aal2' }) {
  const state = { session: initial.session, level: initial.level ?? 'aal2' };
  const listeners = new Set<Listener>();
  const auth = {
    getSession: vi.fn(() => Promise.resolve({ data: { session: state.session }, error: null })),
    mfa: {
      getAuthenticatorAssuranceLevel: vi.fn(() =>
        Promise.resolve({
          data: { currentLevel: state.level, nextLevel: 'aal2', currentAuthenticationMethods: [] },
          error: null,
        }),
      ),
    },
    onAuthStateChange: vi.fn((listener: Listener) => {
      listeners.add(listener);
      return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
    }),
    signOut: vi.fn(() => {
      state.session = null;
      return Promise.resolve({ error: null });
    }),
  };
  return {
    auth: auth as unknown as AuthLike,
    raw: auth,
    state,
    emit(event: string, s: Session | null = state.session) {
      for (const listener of listeners) listener(event, s);
    },
  };
}

export const ME = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  email: `${id}@example.test`,
  firstName: 'Made',
  lastName: 'Up',
  mustChangePassword: false,
  organizations: [{ id: 'org-1', name: 'Example organization', role: 'admin' }],
  ...extra,
});

/** A promise and the functions that settle it, for answers that arrive when the test says. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

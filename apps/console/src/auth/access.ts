// Who may see the console, decided afresh for each session (F-456-4; the contract, section 2).
//
// The console has no sign-in screen of its own (the owner, 2026-12-05): it shares the real app's
// sign-in at `/`, at the same address, through Supabase's stored session. It shows the workspace
// only to a session at `aal2` whose `/me` answer names at least one organization and no temporary
// password. Everything else is a message and a link to `/`.
//
// One rule for answers on their way (F-456-4-D1-01): every check carries the session generation
// it started under. The generation is raised at once, before anything is awaited, on every
// sign-out (here or in another tab), on a sign-in or account change by another person, and on each
// new check; an answer whose generation is no longer current is dropped unread. So an answer that
// was already on its way when the person signed out can never put the workspace back.

import type { Session, SupabaseClient } from '@supabase/supabase-js';

import { fetchMe, type Me, type MeResult } from '../api/me';

export type Access =
  | { kind: 'checking' }
  | { kind: 'not-set-up' }
  | { kind: 'signed-out' }
  | { kind: 'second-factor' }
  | { kind: 'change-password' }
  | { kind: 'no-access' }
  | { kind: 'unavailable' }
  | { kind: 'signing-out' }
  | { kind: 'sign-out-failed' }
  | { kind: 'ready'; me: Me };

/** The part of Supabase's auth client the console uses. */
export type AuthLike = Pick<
  SupabaseClient['auth'],
  'getSession' | 'onAuthStateChange' | 'signOut'
> & {
  mfa: Pick<SupabaseClient['auth']['mfa'], 'getAuthenticatorAssuranceLevel'>;
};

type AskMe = (accessToken: string) => Promise<MeResult>;

export class AccessControl {
  private access: Access;
  private generation = 0;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly auth: AuthLike | null,
    private readonly askMe: AskMe = (token) => fetchMe(token),
    private readonly later: (run: () => void) => void = (run) => setTimeout(run, 0),
  ) {
    this.access = auth ? { kind: 'checking' } : { kind: 'not-set-up' };
  }

  get current(): Access {
    return this.access;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): Access => this.access;

  private set(access: Access): void {
    this.access = access;
    for (const listener of this.listeners) listener();
  }

  /** Drops whatever is on show and every answer on its way. */
  private invalidate(next: Access): void {
    this.generation += 1;
    this.set(next);
  }

  /** Listens to the session; returns the function that stops listening. */
  start(): () => void {
    const auth = this.auth;
    if (!auth) return () => undefined;
    const { data } = auth.onAuthStateChange((event, session) => {
      this.onAuthEvent(event, session);
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }

  /** Exposed for the tests; Supabase calls it through `start`. */
  onAuthEvent(event: string, session: Session | null): void {
    if (event === 'SIGNED_OUT') {
      this.invalidate({ kind: 'signed-out' });
      return;
    }
    // While signing out, and after a sign-out that did not finish, nothing but a finished sign-out
    // changes the screen: a routine event for the same session (Supabase sends one when the tab
    // regains focus) must not reopen the workspace or hide Try again (F-456-4-R2-01).
    if (this.access.kind === 'signing-out' || this.access.kind === 'sign-out-failed') return;
    const shown = this.access.kind === 'ready' ? this.access.me.id : null;
    const sameUser = shown !== null && session?.user.id === shown;
    // A refreshed token, or a sign-in event for the person already shown (Supabase sends one when
    // a tab regains focus): nothing changes on screen; the next call reads the session afresh.
    if (sameUser) return;
    if (
      event === 'INITIAL_SESSION' ||
      event === 'SIGNED_IN' ||
      event === 'TOKEN_REFRESHED' ||
      event === 'USER_UPDATED' ||
      event === 'MFA_CHALLENGE_VERIFIED'
    ) {
      // Another person, or no one shown yet: drop at once, then check. Supabase advises against
      // calling its auth methods inside this callback, so the check runs just after.
      this.invalidate({ kind: 'checking' });
      const generation = this.generation;
      this.later(() => {
        if (generation === this.generation) void this.check();
      });
    }
  }

  /**
   * The token for a call to the Worker, read from the session at that moment: only while the pages
   * are on show, and only the person's they are shown to; null otherwise.
   */
  accessToken = async (): Promise<string | null> => {
    if (!this.auth || this.access.kind !== 'ready') return null;
    const { id } = this.access.me;
    const generation = this.generation;
    const {
      data: { session },
    } = await this.auth.getSession();
    return generation === this.generation && session?.user.id === id ? session.access_token : null;
  };

  /** Checks the session and asks the Worker who it is. Try again calls it too. */
  async check(): Promise<void> {
    const auth = this.auth;
    if (!auth) return;
    this.invalidate({ kind: 'checking' });
    const generation = this.generation;
    const stale = () => generation !== this.generation;
    try {
      const {
        data: { session },
      } = await auth.getSession();
      if (stale()) return;
      if (!session) {
        this.set({ kind: 'signed-out' });
        return;
      }
      const { data: level } = await auth.mfa.getAuthenticatorAssuranceLevel();
      if (stale()) return;
      if (level?.currentLevel !== 'aal2') {
        this.set({ kind: 'second-factor' });
        return;
      }
      const result = await this.askMe(session.access_token);
      if (stale()) return;
      this.set(this.decide(result, session.user.id));
    } catch {
      if (!stale()) this.set({ kind: 'unavailable' });
    }
  }

  private decide(result: MeResult, sessionUserId: string): Access {
    if (result.kind !== 'ok') return { kind: result.kind };
    // An answer about another person than the session's is not trusted.
    if (result.me.id !== sessionUserId) return { kind: 'unavailable' };
    if (result.me.mustChangePassword) return { kind: 'change-password' };
    if (result.me.organizations.length === 0) return { kind: 'no-access' };
    return { kind: 'ready', me: result.me };
  }

  /**
   * Sign out: the screen is emptied at once, and says the person is signed out only once Supabase
   * has ended the shared session (the real app's too). If it could not, the session may still be
   * usable on this device, so the console says so and offers to try again, the workspace still
   * hidden (F-456-4-R1-01).
   */
  async signOut(): Promise<void> {
    const auth = this.auth;
    this.invalidate({ kind: 'signing-out' });
    if (!auth) return;
    const generation = this.generation;
    let failed: boolean;
    try {
      const { error } = await auth.signOut();
      failed = error !== null;
    } catch {
      failed = true;
    }
    // Supabase's own SIGNED_OUT event may already have said so.
    if (generation !== this.generation) return;
    this.set(failed ? { kind: 'sign-out-failed' } : { kind: 'signed-out' });
  }
}

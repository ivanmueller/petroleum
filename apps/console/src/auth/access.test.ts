import { describe, expect, it, vi } from 'vitest';

import type { MeResult } from '../api/me';
import { ME, deferred, fakeAuth, session } from '../test/fakeAuth';
import { AccessControl } from './access';

const ok = (id: string, extra: Record<string, unknown> = {}): MeResult => ({
  kind: 'ok',
  me: ME(id, extra),
});
const now = (run: () => void) => {
  run();
};

describe('the account check', () => {
  it('with no Supabase settings, nothing is set up and nothing is asked', async () => {
    const askMe = vi.fn();
    const control = new AccessControl(null, askMe);
    await control.check();
    expect(control.current).toEqual({ kind: 'not-set-up' });
    expect(askMe).not.toHaveBeenCalled();
  });

  it('no session: signed out, and the Worker is not asked', async () => {
    const askMe = vi.fn();
    const control = new AccessControl(fakeAuth({ session: null }).auth, askMe);
    await control.check();
    expect(control.current).toEqual({ kind: 'signed-out' });
    expect(askMe).not.toHaveBeenCalled();
  });

  it('a session without the second factor is asked for it, and the Worker is not asked', async () => {
    const askMe = vi.fn();
    const control = new AccessControl(
      fakeAuth({ session: session('a'), level: 'aal1' }).auth,
      askMe,
    );
    await control.check();
    expect(control.current).toEqual({ kind: 'second-factor' });
    expect(askMe).not.toHaveBeenCalled();
  });

  it('a member at aal2 gets the workspace, with the session’s own token', async () => {
    const askMe = vi.fn(() => Promise.resolve(ok('a')));
    const control = new AccessControl(fakeAuth({ session: session('a') }).auth, askMe);
    await control.check();
    expect(askMe).toHaveBeenCalledWith('token-a');
    expect(control.current.kind).toBe('ready');
  });

  it.each<[MeResult, string]>([
    [ok('a', { organizations: [] }), 'no-access'],
    [ok('a', { mustChangePassword: true }), 'change-password'],
    [ok('someone-else'), 'unavailable'],
    [{ kind: 'no-access' }, 'no-access'],
    [{ kind: 'second-factor' }, 'second-factor'],
    [{ kind: 'signed-out' }, 'signed-out'],
    [{ kind: 'unavailable' }, 'unavailable'],
  ])('the answer %j shows %s', async (result, kind) => {
    const control = new AccessControl(fakeAuth({ session: session('a') }).auth, () =>
      Promise.resolve(result),
    );
    await control.check();
    expect(control.current.kind).toBe(kind);
  });

  it('an error reading the session is unavailable, never the workspace', async () => {
    const fake = fakeAuth({ session: session('a') });
    fake.raw.getSession.mockRejectedValueOnce(new Error('storage blocked'));
    const control = new AccessControl(fake.auth, () => Promise.resolve(ok('a')));
    await control.check();
    expect(control.current).toEqual({ kind: 'unavailable' });
  });
});

describe('answers on their way (F-456-4-D1-01)', () => {
  it('a 200 that arrives after a sign-out in another tab shows nothing', async () => {
    const fake = fakeAuth({ session: session('a') });
    const pending = deferred<MeResult>();
    const control = new AccessControl(fake.auth, () => pending.promise, now);
    control.start();
    const checking = control.check();
    await vi.waitFor(() => {
      expect(fake.raw.mfa.getAuthenticatorAssuranceLevel).toHaveBeenCalled();
    });
    fake.emit('SIGNED_OUT', null);
    expect(control.current).toEqual({ kind: 'signed-out' });
    pending.resolve(ok('a'));
    await checking;
    expect(control.current).toEqual({ kind: 'signed-out' });
  });

  it('a 200 that arrives after Sign out here shows nothing', async () => {
    const fake = fakeAuth({ session: session('a') });
    const pending = deferred<MeResult>();
    const control = new AccessControl(fake.auth, () => pending.promise, now);
    const checking = control.check();
    await vi.waitFor(() => {
      expect(fake.raw.mfa.getAuthenticatorAssuranceLevel).toHaveBeenCalled();
    });
    void control.signOut();
    pending.resolve(ok('a'));
    await checking;
    await vi.waitFor(() => {
      expect(control.current).toEqual({ kind: 'signed-out' });
    });
    expect(fake.raw.signOut).toHaveBeenCalledOnce();
  });

  it('an earlier check’s answer never replaces a later one', async () => {
    const fake = fakeAuth({ session: session('a') });
    const first = deferred<MeResult>();
    const second = deferred<MeResult>();
    const answers = [first.promise, second.promise];
    const control = new AccessControl(fake.auth, () => answers.shift() ?? first.promise, now);
    const one = control.check();
    await vi.waitFor(() => {
      expect(fake.raw.mfa.getAuthenticatorAssuranceLevel).toHaveBeenCalledTimes(1);
    });
    const two = control.check();
    second.resolve({ kind: 'no-access' });
    await two;
    first.resolve(ok('a'));
    await one;
    expect(control.current).toEqual({ kind: 'no-access' });
  });
});

describe('Sign out (F-456-4-R1-01)', () => {
  it('says signed out only once Supabase has ended the session', async () => {
    const fake = fakeAuth({ session: session('a') });
    const done = deferred<{ error: null }>();
    fake.raw.signOut.mockReturnValueOnce(done.promise);
    const control = new AccessControl(fake.auth, () => Promise.resolve(ok('a')), now);
    await control.check();
    const signingOut = control.signOut();
    expect(control.current).toEqual({ kind: 'signing-out' });
    done.resolve({ error: null });
    await signingOut;
    expect(control.current).toEqual({ kind: 'signed-out' });
  });

  it.each([
    ['an error answer', () => Promise.resolve({ error: new Error('500') })],
    ['a thrown failure', () => Promise.reject(new Error('offline'))],
  ])('%s: the sign-out did not finish, and nothing is shown', async (_name, answer) => {
    const fake = fakeAuth({ session: session('a') });
    fake.raw.signOut.mockImplementationOnce(answer as never);
    const control = new AccessControl(fake.auth, () => Promise.resolve(ok('a')), now);
    await control.check();
    await control.signOut();
    expect(control.current).toEqual({ kind: 'sign-out-failed' });
  });

  it('after a failed sign-out, a routine event for the same session keeps the warning (F-456-4-R2-01)', async () => {
    const fake = fakeAuth({ session: session('a') });
    const askMe = vi.fn(() => Promise.resolve(ok('a')));
    const control = new AccessControl(fake.auth, askMe, now);
    control.start();
    await control.check();
    fake.raw.signOut.mockResolvedValueOnce({ error: new Error('500') } as never);
    await control.signOut();
    for (const event of ['SIGNED_IN', 'TOKEN_REFRESHED', 'INITIAL_SESSION', 'USER_UPDATED'])
      fake.emit(event, session('a'));
    await Promise.resolve();
    expect(control.current).toEqual({ kind: 'sign-out-failed' });
    expect(askMe).toHaveBeenCalledTimes(1);
    fake.emit('SIGNED_OUT', null);
    expect(control.current).toEqual({ kind: 'signed-out' });
  });
});

describe('a change of session while the workspace is open', () => {
  async function ready() {
    const fake = fakeAuth({ session: session('a') });
    const askMe = vi.fn((token: string) =>
      Promise.resolve(ok(token === 'token-a' || token === 'token-a2' ? 'a' : 'b')),
    );
    const control = new AccessControl(fake.auth, askMe, now);
    control.start();
    await control.check();
    expect(control.current.kind).toBe('ready');
    return { fake, askMe, control };
  }

  it('a sign-out anywhere drops the workspace at once', async () => {
    const { fake, control } = await ready();
    fake.emit('SIGNED_OUT', null);
    expect(control.current).toEqual({ kind: 'signed-out' });
  });

  it('a refreshed token or a sign-in event for the same person keeps the workspace', async () => {
    const { fake, askMe, control } = await ready();
    const before = control.current;
    fake.emit('TOKEN_REFRESHED', session('a', 'token-a2'));
    fake.emit('SIGNED_IN', session('a', 'token-a2'));
    expect(control.current).toBe(before);
    expect(askMe).toHaveBeenCalledTimes(1);
  });

  it('another person signing in drops the first person’s workspace before anything is asked', async () => {
    const { fake, control } = await ready();
    const shown: string[] = [];
    control.subscribe(() => shown.push(control.current.kind));
    fake.state.session = session('b');
    fake.emit('SIGNED_IN', session('b'));
    expect(shown[0]).toBe('checking');
    await vi.waitFor(() => {
      expect(control.current.kind).toBe('ready');
    });
    expect(control.current.kind === 'ready' && control.current.me.id).toBe('b');
  });

  it('stops listening when stopped', () => {
    const fake = fakeAuth({ session: session('a') });
    const control = new AccessControl(fake.auth, () => Promise.resolve(ok('a')), now);
    const stop = control.start();
    stop();
    const before = control.current;
    fake.emit('SIGNED_OUT', null);
    expect(control.current).toBe(before);
  });
});

describe('the token for a call to the Worker', () => {
  const ready = async () => {
    const fake = fakeAuth({ session: session('a') });
    const control = new AccessControl(fake.auth, () => Promise.resolve(ok('a')), now);
    await control.check();
    return { fake, control };
  };

  it('is the session’s own at that moment, a refreshed one included', async () => {
    const { fake, control } = await ready();
    expect(await control.accessToken()).toBe('token-a');
    fake.state.session = session('a', 'token-a-2');
    expect(await control.accessToken()).toBe('token-a-2');
  });

  it('is none before the check, after a sign-out, or for another person', async () => {
    const { fake, control } = await ready();
    fake.state.session = session('b');
    expect(await control.accessToken()).toBeNull();
    await control.signOut();
    expect(await control.accessToken()).toBeNull();
    expect(await new AccessControl(fake.auth).accessToken()).toBeNull();
    expect(await new AccessControl(null).accessToken()).toBeNull();
  });

  it('is none when the person signs out while it is read', async () => {
    const { fake, control } = await ready();
    const asked = control.accessToken();
    control.onAuthEvent('SIGNED_OUT', null);
    expect(await asked).toBeNull();
    expect(fake.state.session).not.toBeNull();
  });
});

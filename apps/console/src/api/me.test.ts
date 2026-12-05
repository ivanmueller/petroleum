import { describe, expect, it, vi } from 'vitest';

import { fetchMe, parseMe } from './me';

const ME = {
  id: 'user-1',
  email: 'someone@example.test',
  firstName: 'Made',
  lastName: 'Up',
  mustChangePassword: false,
  organizations: [{ id: 'org-1', name: 'Example organization', role: 'admin' }],
};

const answer = (status: number, body: unknown) =>
  vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
    );

describe('parseMe', () => {
  it('reads the fields the console uses', () => {
    expect(parseMe(ME)).toEqual(ME);
  });

  it('refuses an answer missing a field or of the wrong type', () => {
    expect(parseMe(null)).toBeNull();
    expect(parseMe({ ...ME, id: '' })).toBeNull();
    expect(parseMe({ ...ME, mustChangePassword: 'no' })).toBeNull();
    expect(parseMe({ ...ME, organizations: [{ id: 'org-1', name: 'x' }] })).toBeNull();
    expect(parseMe({ ...ME, organizations: 'all' })).toBeNull();
  });
});

describe('fetchMe', () => {
  it('asks the same address with the token, never from a cache', async () => {
    const fetcher = answer(200, ME);
    await fetchMe('token-1', fetcher);
    expect(fetcher).toHaveBeenCalledWith('/api/v1/me', {
      headers: { Authorization: 'Bearer token-1' },
      cache: 'no-store',
    });
  });

  it.each([
    [200, ME, { kind: 'ok', me: ME }],
    [401, { error: { code: 'UNAUTHENTICATED', message: 'x' } }, { kind: 'signed-out' }],
    [403, { error: { code: 'MFA_REQUIRED', message: 'x' } }, { kind: 'second-factor' }],
    [403, { error: { code: 'FORBIDDEN', message: 'x' } }, { kind: 'no-access' }],
    [403, 'not json', { kind: 'no-access' }],
    [503, { error: { code: 'DATABASE_UNAVAILABLE', message: 'x' } }, { kind: 'unavailable' }],
    [500, 'oops', { kind: 'unavailable' }],
    [200, 'not json', { kind: 'unavailable' }],
    [200, { ...ME, id: 7 }, { kind: 'unavailable' }],
  ])('%i %j is %j', async (status, body, expected) => {
    expect(await fetchMe('t', answer(status, body))).toEqual(expected);
  });

  it('a network failure is unavailable', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'));
    expect(await fetchMe('t', fetcher)).toEqual({ kind: 'unavailable' });
  });
});

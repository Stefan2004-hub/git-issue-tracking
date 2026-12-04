import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { authorizeWrite, getSession, isAllowed, setSession } from './session';

afterEach(() => vi.unstubAllEnvs());
function response() {
  const headers = new Map<string, string | string[]>();
  const res = { setHeader: (key: string, value: string | string[]) => { headers.set(key, value); return res; }, getHeader: (key: string) => headers.get(key), status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  return { res: res as unknown as VercelResponse, headers };
}

describe('editor sessions', () => {
  it('accepts signed sessions only for currently allowed logins and same-origin writes', () => {
    vi.stubEnv('SESSION_SECRET', '12345678901234567890123456789012');
    vi.stubEnv('EDITOR_GITHUB_LOGINS', 'alice,bob');
    vi.stubEnv('APP_URL', 'https://tracker.example');
    const { res, headers } = response();
    setSession(res, 'Alice');
    const cookie = (headers.get('Set-Cookie') as string[])[0].split(';')[0];
    const req = { headers: { cookie, origin: 'https://tracker.example' } } as VercelRequest;
    expect(getSession(req)?.login).toBe('alice');
    expect(authorizeWrite(req, response().res)).toBe(true);
    vi.stubEnv('EDITOR_GITHUB_LOGINS', 'bob');
    expect(isAllowed('alice')).toBe(false);
    expect(authorizeWrite(req, response().res)).toBe(false);
    expect(getSession({ headers: { cookie: cookie.replace(/.$/, 'x') } } as VercelRequest)).toBeNull();
  });
});

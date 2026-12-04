import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import login from './login';
import callback from './callback';
import { getSession } from '../../src/server/session';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
function mockResponse() {
  const headers = new Map<string, string | string[]>();
  const result = {
    code: 200, body: undefined as unknown, location: '',
    setHeader(key: string, value: string | string[]) { headers.set(key, value); return this; },
    getHeader(key: string) { return headers.get(key); },
    status(code: number) { this.code = code; return this; },
    json(body: unknown) { this.body = body; return this; },
    end() { return this; },
    redirect(code: number, location: string) { this.code = code; this.location = location; return this; },
  };
  return { res: result as unknown as VercelResponse, raw: result, headers };
}
function config() {
  vi.stubEnv('APP_URL', 'https://tracker.example');
  vi.stubEnv('SESSION_SECRET', '12345678901234567890123456789012');
  vi.stubEnv('GITHUB_OAUTH_CLIENT_ID', 'client');
  vi.stubEnv('GITHUB_OAUTH_CLIENT_SECRET', 'secret');
  vi.stubEnv('EDITOR_GITHUB_LOGINS', 'alice');
}

describe('GitHub OAuth', () => {
  it('checks the OAuth state and allows an approved account', async () => {
    config();
    const start = mockResponse(); login({ method: 'GET' } as unknown as VercelRequest, start.res);
    const state = new URL(start.raw.location).searchParams.get('state')!;
    const cookie = (start.headers.get('Set-Cookie') as string).split(';')[0];
    const rejected = mockResponse(); await callback({ method: 'GET', query: { code: 'abc', state: 'wrong' }, headers: { cookie } } as unknown as VercelRequest, rejected.res);
    expect(rejected.raw.code).toBe(400);
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'oauth-token' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ login: 'Alice' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const accepted = mockResponse(); await callback({ method: 'GET', query: { code: 'abc', state }, headers: { cookie } } as unknown as VercelRequest, accepted.res);
    expect(accepted.raw.location).toBe('https://tracker.example');
    const sessionCookie = (accepted.headers.get('Set-Cookie') as string[]).find((item) => item.startsWith('issue_editor_session='))!.split(';')[0];
    expect(getSession({ headers: { cookie: sessionCookie } } as unknown as VercelRequest)?.login).toBe('alice');
  });
  it('does not issue a session for an unapproved account', async () => {
    config();
    const start = mockResponse(); login({ method: 'GET' } as unknown as VercelRequest, start.res);
    const state = new URL(start.raw.location).searchParams.get('state')!;
    const cookie = (start.headers.get('Set-Cookie') as string).split(';')[0];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'oauth-token' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ login: 'mallory' }), { status: 200 })));
    const denied = mockResponse(); await callback({ method: 'GET', query: { code: 'abc', state }, headers: { cookie } } as unknown as VercelRequest, denied.res);
    expect(denied.raw.location).toBe('https://tracker.example/?auth=denied');
    expect(denied.headers.get('Set-Cookie')).not.toContain('issue_editor_session=');
  });
});

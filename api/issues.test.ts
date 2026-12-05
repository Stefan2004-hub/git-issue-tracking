import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import handler from './issues';
import { setSession } from '../src/server/session';
import { createHash } from 'node:crypto';

const issue = (number: number) => ({ number, title: `Issue ${number}`, state: 'open', body: 'Body', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', closed_at: null, labels: [] });
function mockResponse() {
  const headers = new Map<string, string | string[]>();
  const res = {
    code: 200, body: undefined as unknown,
    status(code: number) { this.code = code; return this; },
    json(body: unknown) { this.body = body; return this; },
    end() { return this; },
    setHeader(key: string, value: string | string[]) { headers.set(key, value); return this; },
    getHeader(key: string) { return headers.get(key); },
    redirect: vi.fn(),
  };
  return { res: res as unknown as VercelResponse, raw: res, headers };
}
function request(method: string, query: Record<string, string> = {}, body: unknown = {}, cookie?: string): VercelRequest {
  return { method, query, body, headers: { ...(cookie ? { cookie, origin: 'http://localhost:3000' } : {}) } } as VercelRequest;
}
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
function configure() {
  vi.stubEnv('GITHUB_TOKEN', 'test-token'); vi.stubEnv('GITHUB_OWNER', 'owner'); vi.stubEnv('GITHUB_REPO', 'repo');
  vi.stubEnv('SESSION_SECRET', '12345678901234567890123456789012'); vi.stubEnv('EDITOR_GITHUB_LOGINS', 'alice'); vi.stubEnv('APP_URL', 'http://localhost:3000');
}
function editorCookie(): string {
  const { res, headers } = mockResponse(); setSession(res, 'alice'); return (headers.get('Set-Cookie') as string[])[0].split(';')[0];
}

describe('issue API', () => {
  it('continues after a full upstream page with pull requests and hashes all issue versions', async () => {
    configure();
    const first = Array.from({ length: 100 }, (_, index) => index === 49
      ? { ...issue(50), pull_request: {}, body: 'PR body' }
      : { ...issue(index + 1), body: `Body ${index + 1}` });
    const second = [{ ...issue(101), body: '<!-- meta: {"created_at":"2025-12-01T00:00:00Z"} -->\nLater issue' }];
    const fetchMock = vi.fn()
      .mockImplementationOnce(async () => new Response(JSON.stringify(first), { status: 200 }))
      .mockImplementationOnce(async () => new Response(JSON.stringify(second), { status: 200 }))
      .mockImplementationOnce(async () => new Response(JSON.stringify(first), { status: 200 }))
      .mockImplementationOnce(async () => new Response(JSON.stringify(second), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const firstRes = mockResponse();
    await handler(request('GET', { mode: 'summary' }), firstRes.res);
    const items = (firstRes.raw.body as { items: Array<{ number: number; createdAt: string; cleanBody?: string }> }).items;
    expect(items).toHaveLength(100);
    expect(items.map((item) => item.number)).toEqual([...Array.from({ length: 100 }, (_, index) => index + 1).filter((number) => number !== 50), 101]);
    expect(items[99].createdAt).toBe('2025-12-01T00:00:00.000Z');
    expect(items[99].cleanBody).toBeUndefined();
    const expectedEtag = `"${createHash('sha256').update(items.map((item) => `${item.number}:2026-01-01T00:00:00Z`).sort().join('|')).digest('hex')}"`;
    expect(firstRes.headers.get('ETag')).toBe(expectedEtag);

    const unchanged = mockResponse();
    await handler({ ...request('GET', { mode: 'summary' }), headers: { 'if-none-match': expectedEtag } } as VercelRequest, unchanged.res);
    expect(unchanged.raw.code).toBe(304);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[1][0]).toContain('page=2');
    expect(fetchMock.mock.calls[3][0]).toContain('page=2');
  });
  it('paginates all issues, filters pull requests, and honors summary ETags', async () => {
    configure();
    const first = Array.from({ length: 100 }, (_, index) => issue(index + 1));
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(first), { status: 200 })).mockResolvedValueOnce(new Response(JSON.stringify([issue(101), { ...issue(102), pull_request: {} }]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(first), { status: 200 })).mockResolvedValueOnce(new Response(JSON.stringify([issue(101), { ...issue(102), pull_request: {} }]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const firstRes = mockResponse(); await handler(request('GET'), firstRes.res);
    expect(firstRes.raw.code).toBe(200);
    expect((firstRes.raw.body as { items: unknown[] }).items).toHaveLength(101);
    const etag = firstRes.headers.get('ETag') as string;
    const secondRes = mockResponse(); await handler({ ...request('GET'), headers: { 'if-none-match': etag } } as VercelRequest, secondRes.res);
    expect(secondRes.raw.code).toBe(304);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
  it('rejects anonymous writes before calling GitHub', async () => {
    configure(); const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
    const response = mockResponse(); await handler(request('POST', {}, { title: 'New' }), response.res);
    expect(response.raw.code).toBe(401); expect(fetchMock).not.toHaveBeenCalled();
  });
  it('reports the created issue number if the close step fails', async () => {
    configure(); const cookie = editorCookie();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(issue(7)), { status: 201 })).mockResolvedValueOnce(new Response('{}', { status: 500 })));
    const response = mockResponse(); await handler(request('POST', {}, { title: 'Historical', createdAt: '2026-01-01T00:00:00Z', closedAt: '2026-01-01T01:00:00Z' }, cookie), response.res);
    expect(response.raw.code).toBe(502); expect(response.raw.body).toMatchObject({ issueNumber: 7, partial: true });
  });
  it('closes and reopens while retaining historical creation time', async () => {
    configure(); const cookie = editorCookie();
    const historical = '<!-- meta: {"created_at":"2025-12-31T00:00:00Z"} -->\nBody';
    const closed = { ...issue(4), state: 'closed', body: historical, closed_at: '2026-01-01T01:00:00Z' };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...issue(4), body: historical }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(closed), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(closed), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...issue(4), body: historical }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const closeRes = mockResponse(); await handler(request('PATCH', {}, { issueNumber: 4, state: 'closed' }, cookie), closeRes.res);
    expect(closeRes.raw.code).toBe(200);
    const closePayload = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(closePayload.body).toContain('2025-12-31T00:00:00.000Z');
    expect(closePayload.body).toContain('closed_at');
    const reopenRes = mockResponse(); await handler(request('PATCH', {}, { issueNumber: 4, state: 'open' }, cookie), reopenRes.res);
    const reopenPayload = JSON.parse(fetchMock.mock.calls[3][1].body as string);
    expect(reopenPayload.body).toContain('"closed_at":null');
    expect(reopenPayload.body).toContain('2025-12-31T00:00:00.000Z');
  });
});

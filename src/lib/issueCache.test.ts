import { afterEach, describe, expect, it, vi } from 'vitest';
import { issueCache } from './issueCache';
import type { IssueSummary } from './issueParser';

const summary = (updatedAt: string): IssueSummary => ({ number: 1, title: 'One', state: 'open', labels: [], createdAt: '2026-01-01T00:00:00Z', closedAt: null, durationMs: null, durationLabel: 'Open', excerpt: 'Body', hasLongBody: false, updatedAt });
afterEach(() => { issueCache.clearCache(); vi.unstubAllGlobals(); });
describe('issue cache', () => {
  it('uses the ETag on refresh and invalidates changed details', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ items: [summary('v1')] }), { status: 200, headers: { ETag: '"first"' } }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [summary('v2')] }), { status: 200, headers: { ETag: '"second"' } }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await issueCache.getSummaries()).toHaveLength(1);
    issueCache.upsertDetail({ ...summary('v1'), cleanBody: 'Full body', rawMeta: {} });
    expect(issueCache.getCachedDetail(1)?.cleanBody).toBe('Full body');
    await issueCache.getSummaries({ forceRefresh: true });
    expect(fetchMock.mock.calls[1][1].headers['If-None-Match']).toBe('"first"');
    expect(issueCache.getCachedDetail(1)).not.toBeNull();
    await issueCache.getSummaries({ forceRefresh: true });
    expect(issueCache.getCachedDetail(1)).toBeNull();
  });
});

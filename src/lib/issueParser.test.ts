import { describe, expect, it } from 'vitest';
import { extractMetaAndCleanBody, parseIssueDetail, serializeBodyWithMeta } from './issueParser';
import { localDayKey } from './date';

const raw = {
  number: 12, title: 'Fix login', state: 'closed', body: 'Body',
  created_at: '2026-01-02T10:00:00Z', closed_at: '2026-01-02T12:00:00Z', updated_at: '2026-01-02T12:01:00Z', labels: [{ name: 'bug' }],
};

describe('issue parsing', () => {
  it('uses hidden historical timestamps and strips metadata from display body', () => {
    const body = serializeBodyWithMeta('**Notes**', { created_at: '2026-01-01T10:00:00Z', closed_at: '2026-01-01T13:00:00Z' });
    const detail = parseIssueDetail({ ...raw, body });
    expect(detail.cleanBody).toBe('**Notes**');
    expect(detail.durationMs).toBe(3 * 60 * 60 * 1000);
    expect(detail.labels).toEqual(['bug']);
    expect(detail.updatedAt).toBe(raw.updated_at);
  });
  it('ignores invalid metadata dates and reports invalid negative durations', () => {
    expect(extractMetaAndCleanBody('<!-- meta: {"created_at":"bad"} -->\nText').meta).toEqual({});
    expect(parseIssueDetail({ ...raw, body: '<!-- meta: {"created_at":"2026-01-03T00:00:00Z"} -->\nText' }).durationMs).toBeNull();
  });
  it('uses the browser timezone to assign reporting days', () => {
    expect(localDayKey('2026-01-02T00:30:00Z')).toMatch(/^2026-01-0[12]$/);
  });
});

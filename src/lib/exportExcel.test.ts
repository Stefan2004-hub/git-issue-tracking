import { afterEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { exportFilteredIssuesToExcel } from './exportExcel';
import { issueCache } from './issueCache';
import type { IssueSummary } from './issueParser';

vi.mock('xlsx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('xlsx')>();
  return { ...actual, writeFile: vi.fn() };
});
const summary: IssueSummary = { number: 3, title: 'Report task', state: 'closed', labels: ['report'], createdAt: '2026-01-01T10:00:00Z', closedAt: '2026-01-01T12:00:00Z', durationMs: 7_200_000, durationLabel: '0d 2h 0m', excerpt: 'Excerpt', hasLongBody: true, updatedAt: 'v1' };
afterEach(() => { issueCache.clearCache(); vi.restoreAllMocks(); });
describe('Excel export', () => {
  it('exports summaries without fetching descriptions', async () => {
    const detailFetch = vi.spyOn(issueCache, 'getIssueDetail');
    await exportFilteredIssuesToExcel({ filteredIssues: [summary], filters: { status: 'closed' } });
    expect(detailFetch).not.toHaveBeenCalled();
    const workbook = vi.mocked(XLSX.writeFile).mock.calls.at(-1)![0];
    expect(workbook.SheetNames).toEqual(['Tasks', 'Daily Summary', 'Filters Applied']);
    expect(XLSX.utils.sheet_to_json(workbook.Sheets.Tasks)[0]).toMatchObject({ Title: 'Report task', Summary: 'Excerpt' });
  });
  it('fetches requested full descriptions and stops on failure', async () => {
    vi.spyOn(issueCache, 'getIssueDetail').mockResolvedValue({ ...summary, cleanBody: 'Full **Markdown**', rawMeta: {} });
    await exportFilteredIssuesToExcel({ filteredIssues: [summary], filters: {}, includeFullDescriptions: true });
    const workbook = vi.mocked(XLSX.writeFile).mock.calls.at(-1)![0];
    expect(XLSX.utils.sheet_to_json(workbook.Sheets.Tasks)[0]).toMatchObject({ Description: 'Full **Markdown**' });
    vi.spyOn(issueCache, 'getIssueDetail').mockRejectedValue(new Error('network'));
    await expect(exportFilteredIssuesToExcel({ filteredIssues: [summary], filters: {}, includeFullDescriptions: true })).rejects.toThrow('Could not load the full description');
  });
});

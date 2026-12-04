import type * as XLSXType from 'xlsx';
import { issueCache } from './issueCache';
import { IssueSummary } from './issueParser';
import { localDayKey } from './date';

export interface ActiveReportFilters {
  search?: string;
  status?: 'all' | 'open' | 'closed';
  label?: string;
  fromDate?: string; // YYYY-MM-DD
  toDate?: string;   // YYYY-MM-DD
}

export interface ExportExcelOptions {
  filteredIssues: IssueSummary[];
  filters: ActiveReportFilters;
  includeFullDescriptions?: boolean;
  filenamePrefix?: string;
  onProgress?: (loaded: number, total: number) => void;
}

const EXCEL_MAX_CELL_CHARS = 32_767;
const DETAIL_FETCH_CONCURRENCY = 5;

function formatReadableTimestamp(isoString: string | null | undefined): string {
  if (!isoString) return '';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;
  return parsed.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function roundHours(durationMs: number | null): number | '' {
  if (durationMs === null || durationMs < 0) return '';
  return Number((durationMs / 3_600_000).toFixed(2));
}

function clampCellText(text: string): string {
  if (text.length <= EXCEL_MAX_CELL_CHARS) return text;
  return `${text.slice(0, EXCEL_MAX_CELL_CHARS - 16)}… [truncated]`;
}

async function fetchMissingDetailsWithLimit(
  issues: IssueSummary[],
  onProgress?: (loaded: number, total: number) => void
): Promise<Map<number, string>> {
  const descriptions = new Map<number, string>();
  const missing: IssueSummary[] = [];

  for (const issue of issues) {
    const cached = issueCache.getCachedDetail(issue.number);
    if (cached) {
      descriptions.set(issue.number, cached.cleanBody);
    } else {
      missing.push(issue);
    }
  }

  const totalToLoad = missing.length;
  let completed = 0;
  onProgress?.(completed, totalToLoad);

  if (totalToLoad === 0) {
    return descriptions;
  }

  let cursor = 0;
  const workerCount = Math.min(DETAIL_FETCH_CONCURRENCY, totalToLoad);

  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < totalToLoad) {
      const currentIndex = cursor;
      cursor += 1;
      const target = missing[currentIndex];

      try {
        const detail = await issueCache.getIssueDetail(target.number);
        descriptions.set(target.number, detail.cleanBody);
      } catch {
        throw new Error(`Could not load the full description for issue #${target.number}.`);
      } finally {
        completed += 1;
        onProgress?.(completed, totalToLoad);
      }
    }
  });

  await Promise.all(workers);
  return descriptions;
}

function buildDailySummaryRows(issues: IssueSummary[]): Array<Record<string, string | number>> {
  const dailyMap = new Map<
    string,
    {
      date: string;
      createdCount: number;
      closedCount: number;
      closedDurationsHours: number[];
    }
  >();

  const ensureDay = (dateKey: string) => {
    let entry = dailyMap.get(dateKey);
    if (!entry) {
      entry = {
        date: dateKey,
        createdCount: 0,
        closedCount: 0,
        closedDurationsHours: [],
      };
      dailyMap.set(dateKey, entry);
    }
    return entry;
  };

  for (const issue of issues) {
    const createdDay = localDayKey(issue.createdAt);
    if (createdDay) {
      ensureDay(createdDay).createdCount += 1;
    }

    if (issue.state === 'closed' && issue.closedAt) {
      const closedDay = localDayKey(issue.closedAt);
      if (closedDay) {
        const entry = ensureDay(closedDay);
        entry.closedCount += 1;
        if (issue.durationMs !== null && issue.durationMs > 0) {
          entry.closedDurationsHours.push(issue.durationMs / 3_600_000);
        }
      }
    }
  }

  return Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day) => {
      const avgHours =
        day.closedDurationsHours.length > 0
          ? Number(
              (
                day.closedDurationsHours.reduce((sum, val) => sum + val, 0) /
                day.closedDurationsHours.length
              ).toFixed(2)
            )
          : '';

      return {
        Date: day.date,
        'Tasks Created': day.createdCount,
        'Tasks Closed': day.closedCount,
        'Avg Resolution (Hours)': avgHours,
      };
    });
}

function setAutoColumnWidths(
  worksheet: XLSXType.WorkSheet,
  rows: Array<Record<string, unknown>>,
  maxWidth = 55
): void {
  if (rows.length === 0) return;

  const headers = Object.keys(rows[0]);
  worksheet['!cols'] = headers.map((header) => {
    let longest = header.length;
    for (const row of rows) {
      const rawValue = row[header];
      const text = rawValue === null || rawValue === undefined ? '' : String(rawValue);
      const firstLineLength = text.split('\n')[0]?.length ?? 0;
      if (firstLineLength > longest) {
        longest = firstLineLength;
      }
    }
    return { wch: Math.min(Math.max(longest + 3, 12), maxWidth) };
  });
}

export async function exportFilteredIssuesToExcel({
  filteredIssues,
  filters,
  includeFullDescriptions = false,
  filenamePrefix = 'work-report',
  onProgress,
}: ExportExcelOptions): Promise<string> {
  const XLSX = await import('xlsx');
  const fullDescriptions = includeFullDescriptions
    ? await fetchMissingDetailsWithLimit(filteredIssues, onProgress)
    : null;

  const taskRows = filteredIssues.map((issue) => {
    const baseRow: Record<string, string | number> = {
      'Issue #': issue.number,
      Title: issue.title,
      Status: issue.state === 'closed' ? 'Closed' : 'Open',
      'Created At': formatReadableTimestamp(issue.createdAt),
      'Closed At': formatReadableTimestamp(issue.closedAt),
      'Duration (Hours)': roundHours(issue.durationMs),
      'Duration (Formatted)': issue.durationLabel,
      Labels: issue.labels.join(', '),
    };

    if (includeFullDescriptions && fullDescriptions) {
      baseRow.Description = clampCellText(
        fullDescriptions.get(issue.number) ?? issue.excerpt
      );
    } else {
      baseRow.Summary = clampCellText(issue.excerpt);
    }

    return baseRow;
  });

  const dailySummaryRows = buildDailySummaryRows(filteredIssues);

  const openCount = filteredIssues.filter((i) => i.state === 'open').length;
  const closedCount = filteredIssues.length - openCount;
  const validDurations = filteredIssues
    .map((i) => i.durationMs)
    .filter((ms): ms is number => ms !== null && ms > 0);
  const avgDurationHours =
    validDurations.length > 0
      ? Number(
          (
            validDurations.reduce((sum, ms) => sum + ms, 0) /
            validDurations.length /
            3_600_000
          ).toFixed(2)
        )
      : 'N/A';

  const metadataRows = [
    { Field: 'Exported At (UTC)', Value: formatReadableTimestamp(new Date().toISOString()) },
    { Field: 'Total Filtered Issues', Value: filteredIssues.length },
    { Field: 'Open Issues', Value: openCount },
    { Field: 'Closed Issues', Value: closedCount },
    { Field: 'Avg Resolution (Hours)', Value: avgDurationHours },
    { Field: 'Search Filter', Value: filters.search?.trim() || 'None' },
    { Field: 'Status Filter', Value: filters.status ?? 'all' },
    { Field: 'Label Filter', Value: filters.label || 'All' },
    { Field: 'From Date', Value: filters.fromDate || 'Any' },
    { Field: 'To Date', Value: filters.toDate || 'Any' },
    {
      Field: 'Description Mode',
      Value: includeFullDescriptions ? 'Full Markdown Body' : 'Summary Excerpt',
    },
  ];

  const workbook = XLSX.utils.book_new();

  const tasksSheet = XLSX.utils.json_to_sheet(
    taskRows.length > 0
      ? taskRows
      : [{ Message: 'No issues matched the selected filters.' }]
  );
  setAutoColumnWidths(tasksSheet, taskRows);
  XLSX.utils.book_append_sheet(workbook, tasksSheet, 'Tasks');

  const dailySheet = XLSX.utils.json_to_sheet(
    dailySummaryRows.length > 0
      ? dailySummaryRows
      : [{ Message: 'No daily activity for the selected filters.' }]
  );
  setAutoColumnWidths(dailySheet, dailySummaryRows, 30);
  XLSX.utils.book_append_sheet(workbook, dailySheet, 'Daily Summary');

  const metaSheet = XLSX.utils.json_to_sheet(metadataRows);
  setAutoColumnWidths(metaSheet, metadataRows, 45);
  XLSX.utils.book_append_sheet(workbook, metaSheet, 'Filters Applied');

  const todayStamp = localDayKey(new Date().toISOString());
  const filename = `${filenamePrefix}-${todayStamp}.xlsx`;
  XLSX.writeFile(workbook, filename);

  return filename;
}

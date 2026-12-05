import type { IssueSummary } from './issueParser';
import { formatDuration } from './issueParser';
import { localPeriodKey, type PeriodGrouping } from './date';

export interface MetricPoint {
  period: string;
  created: number;
  closed: number;
  avgResolutionHours: number | null;
  closedWithDurationCount: number;
}

export function buildAnalytics(issues: IssueSummary[], grouping: PeriodGrouping) {
  let openCount = 0;
  let closedCount = 0;
  let durationSumMs = 0;
  let durationCount = 0;
  const buckets = new Map<string, {
    created: number;
    closed: number;
    durationSumMs: number;
    durationCount: number;
  }>();

  const getBucket = (period: string) => {
    let bucket = buckets.get(period);
    if (!bucket) {
      bucket = { created: 0, closed: 0, durationSumMs: 0, durationCount: 0 };
      buckets.set(period, bucket);
    }
    return bucket;
  };

  for (const issue of issues) {
    if (issue.state === 'closed') closedCount += 1;
    else openCount += 1;

    const createdPeriod = localPeriodKey(issue.createdAt, grouping);
    if (createdPeriod) getBucket(createdPeriod).created += 1;

    if (issue.state === 'closed' && issue.closedAt) {
      const closedPeriod = localPeriodKey(issue.closedAt, grouping);
      if (closedPeriod) {
        const bucket = getBucket(closedPeriod);
        bucket.closed += 1;
        if (issue.durationMs !== null && issue.durationMs > 0) {
          bucket.durationSumMs += issue.durationMs;
          bucket.durationCount += 1;
          durationSumMs += issue.durationMs;
          durationCount += 1;
        }
      }
    }
  }

  const series: MetricPoint[] = Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, bucket]) => ({
      period,
      created: bucket.created,
      closed: bucket.closed,
      closedWithDurationCount: bucket.durationCount,
      avgResolutionHours: bucket.durationCount > 0
        ? Number((bucket.durationSumMs / bucket.durationCount / 3_600_000).toFixed(2))
        : null,
    }));

  return {
    totalCount: issues.length,
    openCount,
    closedCount,
    avgDurationLabel: durationCount > 0 ? formatDuration(Math.round(durationSumMs / durationCount)) : 'N/A',
    series,
  };
}

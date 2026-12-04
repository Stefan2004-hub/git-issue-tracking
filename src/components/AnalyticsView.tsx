import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { formatDuration, IssueSummary } from '../lib/issueParser';
import { localDayKey } from '../lib/date';

export interface AnalyticsViewProps {
  issues: IssueSummary[];
}

interface DailyMetricPoint {
  date: string;
  created: number;
  closed: number;
  avgResolutionHours: number;
  closedWithDurationCount: number;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ issues }) => {
  const analytics = useMemo(() => {
    let openCount = 0;
    let closedCount = 0;
    const validDurationsMs: number[] = [];

    const dayBuckets = new Map<
      string,
      {
        date: string;
        created: number;
        closed: number;
        durationSumMs: number;
        closedWithDurationCount: number;
      }
    >();

    const getBucket = (dayKey: string) => {
      let bucket = dayBuckets.get(dayKey);
      if (!bucket) {
        bucket = {
          date: dayKey,
          created: 0,
          closed: 0,
          durationSumMs: 0,
          closedWithDurationCount: 0,
        };
        dayBuckets.set(dayKey, bucket);
      }
      return bucket;
    };

    for (const issue of issues) {
      if (issue.state === 'closed') {
        closedCount += 1;
      } else {
        openCount += 1;
      }

      const createdDay = localDayKey(issue.createdAt);
      if (createdDay) {
        getBucket(createdDay).created += 1;
      }

      if (issue.state === 'closed' && issue.closedAt) {
        const closedDay = localDayKey(issue.closedAt);
        if (closedDay) {
          const bucket = getBucket(closedDay);
          bucket.closed += 1;

          if (issue.durationMs !== null && issue.durationMs > 0) {
            validDurationsMs.push(issue.durationMs);
            bucket.durationSumMs += issue.durationMs;
            bucket.closedWithDurationCount += 1;
          }
        }
      }
    }

    const avgDurationMs =
      validDurationsMs.length > 0
        ? Math.round(
            validDurationsMs.reduce((sum, ms) => sum + ms, 0) / validDurationsMs.length
          )
        : null;

    const dailySeries: DailyMetricPoint[] = Array.from(dayBuckets.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((bucket) => ({
        date: bucket.date,
        created: bucket.created,
        closed: bucket.closed,
        closedWithDurationCount: bucket.closedWithDurationCount,
        avgResolutionHours:
          bucket.closedWithDurationCount > 0
            ? Number(
                (
                  bucket.durationSumMs /
                  bucket.closedWithDurationCount /
                  3_600_000
                ).toFixed(2)
              )
            : 0,
      }));

    return {
      totalCount: issues.length,
      openCount,
      closedCount,
      avgDurationLabel: avgDurationMs !== null ? formatDuration(avgDurationMs) : 'N/A',
      dailySeries,
    };
  }, [issues]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Filtered Tasks</CardDescription>
            <CardTitle className="text-3xl">{analytics.totalCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Matches active search, date, status, and label filters
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Open Tasks</CardDescription>
            <CardTitle className="text-3xl">{analytics.openCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Currently active or awaiting completion
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Closed Tasks</CardDescription>
            <CardTitle className="text-3xl">{analytics.closedCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Completed issues with recorded close timestamps
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Avg Resolution Time</CardDescription>
            <CardTitle className="text-2xl">{analytics.avgDurationLabel}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Calculated from created and closed timestamps
          </CardContent>
        </Card>
      </div>

      {analytics.dailySeries.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No Activity Data</CardTitle>
            <CardDescription>
              Adjust or clear your active filters to see daily task counts and durations.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Tasks Created vs. Closed by Day</CardTitle>
              <CardDescription>
                Daily volume grouped by creation and closure dates
              </CardDescription>
            </CardHeader>
            <CardContent className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="created" name="Created" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="closed" name="Closed" fill="#16a34a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Avg Resolution Duration by Day (Hours)</CardTitle>
              <CardDescription>
                Average elapsed time from creation to closure for tasks closed that day
              </CardDescription>
            </CardHeader>
            <CardContent className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis unit="h" tick={{ fontSize: 12 }} />
                  <Tooltip
                    formatter={(value) => [`${value ?? 0} hrs`, 'Avg Duration']}
                  />
                  <Legend />
                  <Bar
                    dataKey="avgResolutionHours"
                    name="Avg Duration (hrs)"
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};

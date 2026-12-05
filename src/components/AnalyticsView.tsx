import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import type { TooltipContentProps } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import type { IssueSummary } from '../lib/issueParser';
import { buildAnalytics } from '../lib/analytics';
import type { PeriodGrouping } from '../lib/date';

export interface AnalyticsViewProps {
  issues: IssueSummary[];
}

const GROUPINGS: PeriodGrouping[] = ['day', 'week', 'month'];

function periodLabel(period: string, grouping: PeriodGrouping): string {
  if (grouping === 'week') return `Week of ${period} (Monday–Sunday)`;
  if (grouping === 'month') return `Month ${period}`;
  return `Day ${period}`;
}

function isChartNavigationKey(event: React.KeyboardEvent<HTMLDivElement>): boolean {
  return !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
    && (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Enter')
    && event.target instanceof Element
    && event.target.matches('svg.recharts-surface')
    && event.target === document.activeElement;
}

interface FloatingChartTooltipProps extends TooltipContentProps {
  grouping: PeriodGrouping;
  duration: boolean;
  dismissed: boolean;
  scrollRegion: React.RefObject<HTMLDivElement | null>;
}

function FloatingChartTooltip({ active, payload, label, coordinate, grouping, duration, dismissed, scrollRegion }: FloatingChartTooltipProps) {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(100);

  useLayoutEffect(() => {
    const measuredHeight = tooltipRef.current?.getBoundingClientRect().height;
    if (measuredHeight && measuredHeight !== height) setHeight(measuredHeight);
  }, [active, label, payload, height]);

  const region = scrollRegion.current;
  const entries = payload.filter((entry) => entry.value !== null && entry.value !== undefined);
  if (!active || dismissed || !coordinate || !region || entries.length === 0) return null;

  const regionBox = region.getBoundingClientRect();
  const width = Math.min(240, document.documentElement.clientWidth - 16);
  const left = Math.max(8, Math.min(regionBox.left + coordinate.x - region.scrollLeft + 12, document.documentElement.clientWidth - width - 8));
  const top = Math.max(8, Math.min(regionBox.top + coordinate.y + 12, document.documentElement.clientHeight - height - 8));

  return createPortal(
    <div
      ref={tooltipRef}
      className="rounded border bg-card p-3 text-sm text-card-foreground shadow-lg"
      style={{ position: 'fixed', left, top, width, zIndex: 50, pointerEvents: 'none' }}
      role="tooltip"
    >
      <div className="mb-1 font-medium">{periodLabel(String(label), grouping)}</div>
      {entries.map((entry) => (
        <div key={String(entry.dataKey)} className="flex items-center justify-between gap-3">
          <span style={{ color: entry.color }}>{entry.name}</span>
          <span>{entry.value}{duration ? ' hrs' : ''}</span>
        </div>
      ))}
    </div>,
    document.body
  );
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ issues }) => {
  const [grouping, setGrouping] = useState<PeriodGrouping>('day');
  const [countsTooltipDismissed, setCountsTooltipDismissed] = useState(false);
  const [durationTooltipDismissed, setDurationTooltipDismissed] = useState(false);
  const countsRegion = useRef<HTMLDivElement>(null);
  const durationRegion = useRef<HTMLDivElement>(null);
  const analytics = useMemo(() => buildAnalytics(issues, grouping), [issues, grouping]);
  const groupName = grouping[0].toUpperCase() + grouping.slice(1);
  const plotWidth = `max(100%, ${analytics.series.length * 64}px)`;

  return (
    <div className="min-w-0 space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardHeader className="pb-2"><CardDescription>Filtered Tasks</CardDescription><CardTitle className="text-3xl">{analytics.totalCount}</CardTitle></CardHeader><CardContent className="text-xs text-muted-foreground">Matches active search, date, status, and label filters</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Open Tasks</CardDescription><CardTitle className="text-3xl">{analytics.openCount}</CardTitle></CardHeader><CardContent className="text-xs text-muted-foreground">Currently active or awaiting completion</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Closed Tasks</CardDescription><CardTitle className="text-3xl">{analytics.closedCount}</CardTitle></CardHeader><CardContent className="text-xs text-muted-foreground">Completed issues with recorded close timestamps</CardContent></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Avg Resolution Time</CardDescription><CardTitle className="text-2xl">{analytics.avgDurationLabel}</CardTitle></CardHeader><CardContent className="text-xs text-muted-foreground">Calculated from created and closed timestamps</CardContent></Card>
      </div>

      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="mb-2 text-sm font-medium">Group both charts by</legend>
        {GROUPINGS.map((option) => (
          <Button key={option} type="button" size="sm" variant={grouping === option ? 'default' : 'outline'} aria-pressed={grouping === option} onClick={() => setGrouping(option)}>
            {option[0].toUpperCase() + option.slice(1)}
          </Button>
        ))}
      </fieldset>

      {analytics.series.length === 0 ? (
        <Card><CardHeader><CardTitle>No Activity Data</CardTitle><CardDescription>Adjust or clear your active filters to see task counts and durations.</CardDescription></CardHeader></Card>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="min-w-0">
            <CardHeader><CardTitle>Tasks Created vs. Closed by {groupName}</CardTitle><CardDescription>Volume grouped by local creation and closure {grouping === 'day' ? 'dates' : grouping === 'week' ? 'weeks starting Monday' : 'calendar months'}</CardDescription></CardHeader>
            <CardContent className="min-w-0">
              <div ref={countsRegion} role="region" tabIndex={0} aria-label={`Tasks created and closed by ${grouping}; scroll horizontally for more periods`} className="h-80 w-full overflow-x-auto overflow-y-hidden" onScroll={() => setCountsTooltipDismissed(true)} onMouseMove={() => setCountsTooltipDismissed(false)} onKeyDown={(event) => { if (isChartNavigationKey(event)) setCountsTooltipDismissed(false); }}>
                <div style={{ width: plotWidth, height: '100%' }}>
                  <ResponsiveContainer key={grouping} width="100%" height="100%">
                    <BarChart data={analytics.series}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="period" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                      <Tooltip content={(props) => <FloatingChartTooltip {...props} grouping={grouping} duration={false} dismissed={countsTooltipDismissed} scrollRegion={countsRegion} />} />
                      <Legend />
                      <Bar dataKey="created" name="Created" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="closed" name="Closed" fill="#16a34a" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader><CardTitle>Avg Resolution Duration by {groupName} (Hours)</CardTitle><CardDescription>Average elapsed time for eligible tasks closed in each {grouping}</CardDescription></CardHeader>
            <CardContent className="min-w-0">
              <div ref={durationRegion} role="region" tabIndex={0} aria-label={`Average resolution duration by ${grouping}; scroll horizontally for more periods`} className="h-80 w-full overflow-x-auto overflow-y-hidden" onScroll={() => setDurationTooltipDismissed(true)} onMouseMove={() => setDurationTooltipDismissed(false)} onKeyDown={(event) => { if (isChartNavigationKey(event)) setDurationTooltipDismissed(false); }}>
                <div style={{ width: plotWidth, height: '100%' }}>
                  <ResponsiveContainer key={grouping} width="100%" height="100%">
                    <BarChart data={analytics.series}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="period" tick={{ fontSize: 12 }} />
                      <YAxis unit="h" tick={{ fontSize: 12 }} />
                      <Tooltip content={(props) => <FloatingChartTooltip {...props} grouping={grouping} duration dismissed={durationTooltipDismissed} scrollRegion={durationRegion} />} />
                      <Legend />
                      <Bar dataKey="avgResolutionHours" name="Avg Duration (hrs)" fill="#d97706" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};

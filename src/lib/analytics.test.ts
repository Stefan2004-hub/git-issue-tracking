import { describe, expect, it } from 'vitest';
import { buildAnalytics } from './analytics';
import { localPeriodKey } from './date';
import type { IssueSummary } from './issueParser';

const makeIssue = (number: number, createdAt: string, closedAt: string | null, durationHours = 0): IssueSummary => ({
  number, title: `Issue ${number}`, state: closedAt ? 'closed' : 'open', labels: [],
  createdAt, closedAt, durationMs: closedAt ? durationHours * 3_600_000 : null,
  durationLabel: '', excerpt: '', hasLongBody: false, updatedAt: createdAt,
});

describe('analytics period grouping', () => {
  it('uses local Monday weeks and calendar months across year boundaries', () => {
    expect(localPeriodKey('2027-01-03T12:00:00', 'week')).toBe('2026-12-28');
    expect(localPeriodKey('2027-01-04T12:00:00', 'week')).toBe('2027-01-04');
    expect(localPeriodKey('2026-12-31T12:00:00', 'month')).toBe('2026-12');
    expect(localPeriodKey('2027-01-01T12:00:00', 'month')).toBe('2027-01');
  });

  it('weights durations by eligible closure count and keeps closure dates outside creation range', () => {
    const issues = [
      makeIssue(1, '2026-12-28T09:00:00', '2027-01-02T10:00:00', 1),
      makeIssue(2, '2026-12-29T09:00:00', '2027-01-02T11:00:00', 1),
      makeIssue(3, '2026-12-30T09:00:00', '2027-01-03T11:00:00', 10),
      makeIssue(4, '2026-12-31T09:00:00', '2027-01-03T11:00:00', 0),
    ];
    const daily = buildAnalytics(issues, 'day');
    expect(daily.series.find((point) => point.period === '2027-01-02')).toMatchObject({ closed: 2, avgResolutionHours: 1 });
    expect(daily.series.find((point) => point.period === '2027-01-03')).toMatchObject({ closed: 2, avgResolutionHours: 10 });
    expect(buildAnalytics(issues, 'week').series.find((point) => point.period === '2026-12-28')).toMatchObject({
      created: 4, closed: 4, closedWithDurationCount: 3, avgResolutionHours: 4,
    });
    expect(buildAnalytics(issues, 'month').series.map((point) => [point.period, point.created, point.closed])).toEqual([
      ['2026-12', 4, 0], ['2027-01', 0, 4],
    ]);
    expect(daily.series.find((point) => point.period === '2026-12-31')?.avgResolutionHours).toBeNull();
  });
});

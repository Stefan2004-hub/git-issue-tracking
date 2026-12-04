import React from 'react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { Skeleton } from './ui/skeleton';
import { IssueSummary } from '../lib/issueParser';

export interface IssueListProps {
  issues: IssueSummary[];
  loading: boolean;
  togglingIssueNumber: number | null;
  canEdit: boolean;
  onSelectIssue: (issueNumber: number) => void;
  onToggleState: (issue: IssueSummary) => void;
}

function formatShortTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export const IssueList: React.FC<IssueListProps> = ({
  issues,
  loading,
  togglingIssueNumber,
  canEdit,
  onSelectIssue,
  onToggleState,
}) => {
  if (loading && issues.length === 0) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, idx) => (
          <Card key={idx}>
            <CardContent className="space-y-2 p-4">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-1/3" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (issues.length === 0) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          No matching issues found. Try adjusting your filters or create a new issue.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {issues.map((issue) => {
        const isClosed = issue.state === 'closed';
        const isToggling = togglingIssueNumber === issue.number;
        const nextState = isClosed ? 'open' : 'closed';

        return (
          <Card
            key={issue.number}
            className="transition-colors hover:bg-muted/40"
          >
            <CardContent className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-start">
              <div
                className="min-w-0 flex-1 cursor-pointer space-y-1.5"
                onClick={() => onSelectIssue(issue.number)}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">
                    #{issue.number}
                  </span>
                  <Badge variant={isClosed ? 'secondary' : 'default'}>
                    {isClosed ? 'Closed' : 'Open'}
                  </Badge>
                  <span className="text-base font-semibold leading-snug hover:underline">
                    {issue.title}
                  </span>
                </div>

                {issue.excerpt && (
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {issue.excerpt}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-muted-foreground">
                  <span>Created: {formatShortTimestamp(issue.createdAt)}</span>
                  {isClosed && (
                    <span>Closed: {formatShortTimestamp(issue.closedAt)}</span>
                  )}
                  <span>Duration: {issue.durationLabel}</span>
                  {issue.hasLongBody && (
                    <span className="text-foreground/70">Full description available</span>
                  )}
                </div>

                {issue.labels.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {issue.labels.map((lbl) => (
                      <Badge key={lbl} variant="outline" className="text-xs">
                        {lbl}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onSelectIssue(issue.number)}
                >
                  Details
                </Button>
                {canEdit && <Button
                  variant={isClosed ? 'secondary' : 'default'}
                  size="sm"
                  disabled={isToggling}
                  onClick={() => onToggleState(issue)}
                >
                  {isToggling
                    ? 'Saving...'
                    : nextState === 'closed'
                    ? 'Close Issue'
                    : 'Reopen Issue'}
                </Button>}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
};

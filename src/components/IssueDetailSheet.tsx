import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { issueCache } from '../lib/issueCache';
import { IssueDetail } from '../lib/issueParser';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from './ui/sheet';
import { Skeleton } from './ui/skeleton';

export interface IssueDetailSheetProps {
  issueNumber: number | null;
  onClose: () => void;
  canEdit: boolean;
  onToggleState: (issueNumber: number, nextState: 'open' | 'closed') => Promise<void>;
}

function formatFullTimestamp(iso: string | null): string {
  if (!iso) return 'Not closed';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export const IssueDetailSheet: React.FC<IssueDetailSheetProps> = ({
  issueNumber,
  onClose,
  canEdit,
  onToggleState,
}) => {
  const [detail, setDetail] = useState<IssueDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (issueNumber === null) {
      setDetail(null);
      setError(null);
      return;
    }

    let cancelled = false;
    const cached = issueCache.getCachedDetail(issueNumber);
    if (cached) {
      setDetail(cached);
      setError(null);
    } else {
      setDetail(null);
      setLoading(true);
      setError(null);
    }

    issueCache
      .getIssueDetail(issueNumber)
      .then((loaded) => {
        if (!cancelled) {
          setDetail(loaded);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to load issue details.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [issueNumber]);

  const handleStateChange = async () => {
    if (!detail || updating) return;
    const nextState: 'open' | 'closed' =
      detail.state === 'closed' ? 'open' : 'closed';

    setUpdating(true);
    setError(null);
    try {
      await onToggleState(detail.number, nextState);
      const refreshed = issueCache.getCachedDetail(detail.number);
      if (refreshed) {
        setDetail(refreshed);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to update issue status.'
      );
    } finally {
      setUpdating(false);
    }
  };

  const isClosed = detail?.state === 'closed';

  return (
    <Sheet open={issueNumber !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        {loading && !detail ? (
          <div className="space-y-4 py-6">
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : error && !detail ? (
          <div className="py-6 text-sm text-destructive">{error}</div>
        ) : detail ? (
          <div className="space-y-6 pb-8">
            <SheetHeader className="space-y-2 text-left">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm text-muted-foreground">
                  #{detail.number}
                </span>
                <Badge variant={isClosed ? 'secondary' : 'default'}>
                  {isClosed ? 'Closed' : 'Open'}
                </Badge>
                {detail.labels.map((lbl) => (
                  <Badge key={lbl} variant="outline">
                    {lbl}
                  </Badge>
                ))}
              </div>
              <SheetTitle className="text-xl">{detail.title}</SheetTitle>
              <SheetDescription className="sr-only">
                Issue timestamps, duration, and Markdown description
              </SheetDescription>
            </SheetHeader>

            <div className="grid grid-cols-1 gap-3 rounded-md border bg-muted/40 p-3 text-xs sm:grid-cols-3">
              <div>
                <div className="text-muted-foreground">Created</div>
                <div className="font-medium">
                  {formatFullTimestamp(detail.createdAt)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Closed</div>
                <div className="font-medium">
                  {formatFullTimestamp(detail.closedAt)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Duration</div>
                <div className="font-medium">{detail.durationLabel}</div>
              </div>
            </div>

            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            {canEdit && <div className="flex items-center justify-end gap-2">
              <Button
                variant={isClosed ? 'default' : 'secondary'}
                disabled={updating}
                onClick={handleStateChange}
              >
                {updating
                  ? 'Updating...'
                  : isClosed
                  ? 'Reopen Issue'
                  : 'Close Issue'}
              </Button>
            </div>}

            <div className="rounded-md border p-4">
              {detail.cleanBody ? (
                <div className="prose prose-sm max-w-none dark:prose-invert">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {detail.cleanBody}
                  </ReactMarkdown>
                </div>
              ) : (
                <p className="text-sm italic text-muted-foreground">
                  No description provided.
                </p>
              )}
            </div>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
};

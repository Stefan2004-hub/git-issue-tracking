import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Input } from './ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { Textarea } from './ui/textarea';

export interface CreateIssuePayload {
  title: string;
  body: string;
  labels: string[];
  createdAt?: string;
  closedAt?: string;
}

export interface CreateIssueDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmitIssue: (payload: CreateIssuePayload) => Promise<void>;
}

function localDatetimeToIso(localValue: string): string | undefined {
  if (!localValue.trim()) return undefined;
  const parsed = new Date(localValue);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

export const CreateIssueDialog: React.FC<CreateIssueDialogProps> = ({
  open,
  onOpenChange,
  onSubmitIssue,
}) => {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [labelsInput, setLabelsInput] = useState('');
  const [showHistoricalDates, setShowHistoricalDates] = useState(false);
  const [createdAtInput, setCreatedAtInput] = useState('');
  const [closedAtInput, setClosedAtInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setTitle('');
    setBody('');
    setLabelsInput('');
    setShowHistoricalDates(false);
    setCreatedAtInput('');
    setClosedAtInput('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Please enter an issue title.');
      return;
    }

    const createdAtIso = showHistoricalDates
      ? localDatetimeToIso(createdAtInput)
      : undefined;
    const closedAtIso = showHistoricalDates
      ? localDatetimeToIso(closedAtInput)
      : undefined;

    if (showHistoricalDates && createdAtInput && !createdAtIso) {
      setError('Invalid Created At date/time.');
      return;
    }
    if (showHistoricalDates && closedAtInput && !closedAtIso) {
      setError('Invalid Closed At date/time.');
      return;
    }
    if (closedAtIso && !createdAtIso) {
      setError('Enter Created At when setting a historical Closed At date.');
      return;
    }
    if (createdAtIso && closedAtIso && new Date(closedAtIso) < new Date(createdAtIso)) {
      setError('Closed At cannot be earlier than Created At.');
      return;
    }

    const labels = labelsInput
      .split(',')
      .map((lbl) => lbl.trim())
      .filter(Boolean);

    setSubmitting(true);
    setError(null);
    try {
      await onSubmitIssue({
        title: trimmedTitle,
        body,
        labels,
        createdAt: createdAtIso,
        closedAt: closedAtIso,
      });
      resetForm();
      onOpenChange(false);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to create issue.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!submitting) {
          if (!nextOpen) resetForm();
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New / Imported Issue</DialogTitle>
          <DialogDescription>
            Paste title and Markdown description from GitHub, or optionally set historical start/finish timestamps.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="issue-title">
              Title
            </label>
            <Input
              id="issue-title"
              placeholder="Issue title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="issue-labels">
              Labels (comma-separated)
            </label>
            <Input
              id="issue-labels"
              placeholder="backend, bug, reporting"
              value={labelsInput}
              onChange={(e) => setLabelsInput(e.target.value)}
              disabled={submitting}
            />
          </div>

          <Tabs defaultValue="write" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="write">Write Markdown</TabsTrigger>
              <TabsTrigger value="preview">Preview</TabsTrigger>
            </TabsList>
            <TabsContent value="write" className="mt-2">
              <Textarea
                rows={10}
                placeholder="Paste issue description in Markdown..."
                value={body}
                onChange={(e) => setBody(e.target.value)}
                disabled={submitting}
              />
            </TabsContent>
            <TabsContent value="preview" className="mt-2">
              <div className="min-h-[220px] rounded-md border p-3">
                {body.trim() ? (
                  <div className="prose prose-sm max-w-none dark:prose-invert">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {body}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Nothing to preview yet.
                  </p>
                )}
              </div>
            </TabsContent>
          </Tabs>

          <div className="rounded-md border p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">
                Historical Timestamps (Optional)
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowHistoricalDates((prev) => !prev)}
                disabled={submitting}
              >
                {showHistoricalDates ? 'Hide' : 'Set Dates'}
              </Button>
            </div>

            {showHistoricalDates && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    className="text-xs text-muted-foreground"
                    htmlFor="created-at-input"
                  >
                    Created At (24h local time)
                  </label>
                  <Input
                    id="created-at-input"
                    type="datetime-local"
                    step="1"
                    value={createdAtInput}
                    onChange={(e) => setCreatedAtInput(e.target.value)}
                    disabled={submitting}
                  />
                </div>
                <div className="space-y-1">
                  <label
                    className="text-xs text-muted-foreground"
                    htmlFor="closed-at-input"
                  >
                    Closed At (optional, 24h local time)
                  </label>
                  <Input
                    id="closed-at-input"
                    type="datetime-local"
                    step="1"
                    value={closedAtInput}
                    onChange={(e) => setClosedAtInput(e.target.value)}
                    disabled={submitting}
                  />
                </div>
              </div>
            )}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Create Issue'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

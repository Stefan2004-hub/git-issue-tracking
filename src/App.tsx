import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import type { CreateIssuePayload } from './components/CreateIssueDialog';
import { FilterBar } from './components/FilterBar';
import { IssueList } from './components/IssueList';
import { Button } from './components/ui/button';
import { Card, CardContent } from './components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './components/ui/tabs';
import { useIssueFilters } from './hooks/useIssueFilters';
import { issueCache } from './lib/issueCache';
import { IssueDetail, IssueSummary } from './lib/issueParser';
import { paginateIssues } from './lib/pagination';

const AnalyticsView = lazy(() => import('./components/AnalyticsView').then((module) => ({ default: module.AnalyticsView })));
const CreateIssueDialog = lazy(() => import('./components/CreateIssueDialog').then((module) => ({ default: module.CreateIssueDialog })));
const IssueDetailSheet = lazy(() => import('./components/IssueDetailSheet').then((module) => ({ default: module.IssueDetailSheet })));

export const App: React.FC = () => {
  const [issues, setIssues] = useState<IssueSummary[]>(() => {
    return issueCache.getCachedSummaries(true) ?? [];
  });
  const [loading, setLoading] = useState<boolean>(() => {
    return !issueCache.getCachedSummaries(false);
  });
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<string | null>(null);
  const [issuePage, setIssuePage] = useState(1);

  const [selectedIssueNumber, setSelectedIssueNumber] = useState<number | null>(
    null
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [togglingIssueNumber, setTogglingIssueNumber] = useState<number | null>(
    null
  );

  const [includeFullDescriptionsInExport, setIncludeFullDescriptionsInExport] =
    useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [lastExportedFile, setLastExportedFile] = useState<string | null>(null);

  const loadIssues = useCallback(async (forceRefresh = false) => {
    if (forceRefresh || !issueCache.getCachedSummaries(false)) {
      setLoading(true);
    }
    setError(null);

    try {
      const items = await issueCache.getSummaries({ forceRefresh });
      setIssues(items);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to load issues from GitHub.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIssues(false);
    void fetch('/api/auth/me').then((res) => res.json()).then((data: { editor?: { login: string } | null }) => setEditor(data.editor?.login ?? null)).catch(() => setEditor(null));
    const auth = new URLSearchParams(window.location.search).get('auth');
    if (auth === 'denied') setError('This GitHub account is not approved to edit issues.');
    if (auth === 'failed') setError('GitHub sign-in failed. Please try again.');
  }, [loadIssues]);

  const signOut = async () => {
    const response = await fetch('/api/auth/logout', { method: 'POST' });
    if (response.ok) setEditor(null);
  };

  const {
    filters,
    reportFilters,
    availableLabels,
    filteredIssues,
    hasActiveFilters,
    setSearch,
    setStatus,
    setLabel,
    setFromDate,
    setToDate,
    resetFilters,
  } = useIssueFilters(issues);

  const { pageCount, currentPage, pageItems, firstShown, lastShown } = paginateIssues(filteredIssues, issuePage);

  useEffect(() => {
    if (issuePage !== currentPage) setIssuePage(currentPage);
  }, [issuePage, currentPage]);

  const changeFilter = <T,>(setter: (value: T) => void) => (value: T) => {
    setIssuePage(1);
    setter(value);
  };

  const handleResetFilters = () => {
    setIssuePage(1);
    resetFilters();
  };

  const syncFromCache = useCallback(() => {
    const latest = issueCache.getCachedSummaries(true);
    if (latest) {
      setIssues([...latest]);
    }
  }, []);

  const handleCreateIssue = useCallback(
    async (payload: CreateIssuePayload) => {
      const response = await fetch('/api/issues', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errBody = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errBody?.error || `Failed to create issue (${response.status})`
        );
      }

      const created = (await response.json()) as IssueDetail;
      issueCache.upsertDetail(created);
      syncFromCache();
    },
    [syncFromCache]
  );

  const handleToggleIssueState = useCallback(
    async (issueNumber: number, nextState: 'open' | 'closed') => {
      setTogglingIssueNumber(issueNumber);
      setError(null);

      try {
        const response = await fetch('/api/issues', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            issueNumber,
            state: nextState,
          }),
        });

        if (!response.ok) {
          const errBody = (await response.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(
            errBody?.error || `Failed to update issue #${issueNumber} (${response.status})`
          );
        }

        const updated = (await response.json()) as IssueDetail;
        issueCache.upsertDetail(updated);
        syncFromCache();
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Failed to update issue status.';
        setError(message);
        throw err;
      } finally {
        setTogglingIssueNumber(null);
      }
    },
    [syncFromCache]
  );

  const handleQuickToggleFromList = useCallback(
    async (issue: IssueSummary) => {
      const nextState: 'open' | 'closed' =
        issue.state === 'closed' ? 'open' : 'closed';
      await handleToggleIssueState(issue.number, nextState);
    },
    [handleToggleIssueState]
  );

  const handleExportExcel = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    setExportProgress(
      includeFullDescriptionsInExport
        ? 'Preparing full descriptions...'
        : 'Building Excel workbook...'
    );
    setLastExportedFile(null);

    try {
      const { exportFilteredIssuesToExcel } = await import('./lib/exportExcel');
      const fileName = await exportFilteredIssuesToExcel({
        filteredIssues,
        filters: reportFilters,
        includeFullDescriptions: includeFullDescriptionsInExport,
        onProgress: (loaded, total) => {
          if (total > 0) {
            setExportProgress(`Loading descriptions ${loaded}/${total}...`);
          }
        },
      });
      setLastExportedFile(fileName);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to export Excel report.'
      );
    } finally {
      setExporting(false);
      setExportProgress(null);
    }
  }, [exporting, filteredIssues, includeFullDescriptionsInExport, reportFilters]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <header className="flex flex-col justify-between gap-4 border-b pb-6 md:flex-row md:items-center">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight">
              Issue Tracker &amp; Work Report
            </h1>
            <p className="text-sm text-muted-foreground">
              GitHub-backed issue log, duration analytics, and client-side Excel export.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {editor ? <><span className="text-xs text-muted-foreground">Editing as {editor}</span><Button variant="ghost" size="sm" onClick={() => void signOut()}>Sign out</Button></> : <a className="ui-button ui-button-outline ui-button-sm" href="/api/auth/login">Editor sign-in</a>}
            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => void loadIssues(true)}
            >
              {loading ? 'Syncing...' : 'Refresh'}
            </Button>
            {editor && <Button size="sm" onClick={() => setCreateOpen(true)}>
              New Issue
            </Button>}
          </div>
        </header>

        {error && (
          <Card className="border-destructive">
            <CardContent className="flex items-center justify-between gap-4 p-4 text-sm text-destructive">
              <span>{error}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setError(null)}
              >
                Dismiss
              </Button>
            </CardContent>
          </Card>
        )}

        <FilterBar
          filters={filters}
          availableLabels={availableLabels}
          hasActiveFilters={hasActiveFilters}
          filteredCount={filteredIssues.length}
          totalCount={issues.length}
          onSearchChange={changeFilter(setSearch)}
          onStatusChange={changeFilter(setStatus)}
          onLabelChange={changeFilter(setLabel)}
          onFromDateChange={changeFilter(setFromDate)}
          onToDateChange={changeFilter(setToDate)}
          onReset={handleResetFilters}
        />

        <div className="flex flex-col justify-between gap-3 rounded-lg border bg-card p-3 sm:flex-row sm:items-center">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={includeFullDescriptionsInExport}
              onChange={(e) =>
                setIncludeFullDescriptionsInExport(e.target.checked)
              }
              disabled={exporting}
              className="h-4 w-4 rounded border-input"
            />
            <span>
              Include full Markdown descriptions in Excel export (fetches uncached details)
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            {exportProgress && (
              <span className="text-xs text-muted-foreground">
                {exportProgress}
              </span>
            )}
            {lastExportedFile && !exporting && (
              <span className="text-xs text-muted-foreground">
                Exported <strong className="text-foreground">{lastExportedFile}</strong>
              </span>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={exporting || filteredIssues.length === 0}
              onClick={() => void handleExportExcel()}
            >
              {exporting ? 'Exporting...' : 'Download Excel (.xlsx)'}
            </Button>
          </div>
        </div>

        <Tabs defaultValue="issues" className="space-y-4">
          <TabsList>
            <TabsTrigger value="issues">
              Issues ({filteredIssues.length})
            </TabsTrigger>
            <TabsTrigger value="analytics">Charts &amp; Durations</TabsTrigger>
          </TabsList>

          <TabsContent value="issues" className="space-y-4">
            <IssueList
              issues={pageItems}
              loading={loading}
              togglingIssueNumber={togglingIssueNumber}
              onSelectIssue={(issueNumber) =>
                setSelectedIssueNumber(issueNumber)
              }
              canEdit={!!editor}
              onToggleState={(issue) => void handleQuickToggleFromList(issue).catch(() => {})}
            />
            {pageCount > 1 && (
              <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Issue pages">
                <span className="text-sm text-muted-foreground">
                  Showing {firstShown}–{lastShown} of {filteredIssues.length} matching issues
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={currentPage === 1} onClick={() => setIssuePage(currentPage - 1)}>Previous</Button>
                  <Button variant="outline" size="sm" disabled={currentPage === pageCount} onClick={() => setIssuePage(currentPage + 1)}>Next</Button>
                </div>
              </nav>
            )}
          </TabsContent>

          <TabsContent value="analytics" className="space-y-4">
            <Suspense fallback={<div>Loading charts...</div>}><AnalyticsView issues={filteredIssues} /></Suspense>
          </TabsContent>
        </Tabs>

        {selectedIssueNumber !== null && <Suspense fallback={null}><IssueDetailSheet
          issueNumber={selectedIssueNumber}
          onClose={() => setSelectedIssueNumber(null)}
          canEdit={!!editor}
          onToggleState={handleToggleIssueState}
        /></Suspense>}

        {createOpen && <Suspense fallback={null}><CreateIssueDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          onSubmitIssue={handleCreateIssue}
        /></Suspense>}
      </div>
    </div>
  );
};

export default App;

import { useMemo, useState } from 'react';
import type { ActiveReportFilters } from '../lib/exportExcel';
import { IssueSummary } from '../lib/issueParser';
import { localDayKey } from '../lib/date';

export type StatusFilter = 'all' | 'open' | 'closed';

export interface IssueFilterState {
  search: string;
  status: StatusFilter;
  label: string;
  fromDate: string; // YYYY-MM-DD
  toDate: string;   // YYYY-MM-DD
}

const DEFAULT_FILTERS: IssueFilterState = {
  search: '',
  status: 'all',
  label: 'all',
  fromDate: '',
  toDate: '',
};

export function useIssueFilters(issues: IssueSummary[]) {
  const [filters, setFilters] = useState<IssueFilterState>(DEFAULT_FILTERS);

  const availableLabels = useMemo(() => {
    const labelSet = new Set<string>();
    for (const issue of issues) {
      for (const lbl of issue.labels) {
        labelSet.add(lbl);
      }
    }
    return Array.from(labelSet).sort((a, b) => a.localeCompare(b));
  }, [issues]);

  const filteredIssues = useMemo(() => {
    const normalizedQuery = filters.search.trim().toLowerCase();
    const cleanQueryNumber = normalizedQuery.startsWith('#')
      ? normalizedQuery.slice(1)
      : normalizedQuery;

    return issues.filter((issue) => {
      if (filters.status !== 'all' && issue.state !== filters.status) {
        return false;
      }

      if (filters.label !== 'all' && !issue.labels.includes(filters.label)) {
        return false;
      }

      if (filters.fromDate || filters.toDate) {
        const issueDay = localDayKey(issue.createdAt);
        if (!issueDay) return false;
        if (filters.fromDate && issueDay < filters.fromDate) return false;
        if (filters.toDate && issueDay > filters.toDate) return false;
      }

      if (normalizedQuery) {
        const matchesNumber =
          cleanQueryNumber.length > 0 &&
          String(issue.number).includes(cleanQueryNumber);
        const matchesTitle = issue.title.toLowerCase().includes(normalizedQuery);
        const matchesExcerpt = issue.excerpt.toLowerCase().includes(normalizedQuery);
        const matchesLabel = issue.labels.some((lbl) =>
          lbl.toLowerCase().includes(normalizedQuery)
        );

        if (!matchesNumber && !matchesTitle && !matchesExcerpt && !matchesLabel) {
          return false;
        }
      }

      return true;
    });
  }, [issues, filters]);

  const hasActiveFilters = useMemo(() => {
    return (
      filters.search.trim().length > 0 ||
      filters.status !== 'all' ||
      filters.label !== 'all' ||
      filters.fromDate.length > 0 ||
      filters.toDate.length > 0
    );
  }, [filters]);

  const reportFilters: ActiveReportFilters = useMemo(
    () => ({
      search: filters.search,
      status: filters.status,
      label: filters.label,
      fromDate: filters.fromDate,
      toDate: filters.toDate,
    }),
    [filters]
  );

  const setSearch = (search: string) =>
    setFilters((prev) => ({ ...prev, search }));

  const setStatus = (status: StatusFilter) =>
    setFilters((prev) => ({ ...prev, status }));

  const setLabel = (label: string) =>
    setFilters((prev) => ({ ...prev, label }));

  const setFromDate = (fromDate: string) =>
    setFilters((prev) => ({ ...prev, fromDate }));

  const setToDate = (toDate: string) =>
    setFilters((prev) => ({ ...prev, toDate }));

  const resetFilters = () => setFilters(DEFAULT_FILTERS);

  return {
    filters,
    reportFilters,
    availableLabels,
    filteredIssues,
    hasActiveFilters,
    setFilters,
    setSearch,
    setStatus,
    setLabel,
    setFromDate,
    setToDate,
    resetFilters,
  };
}

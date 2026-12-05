import React from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { IssueFilterState, StatusFilter } from '../hooks/useIssueFilters';

export interface FilterBarProps {
  filters: IssueFilterState;
  availableLabels: string[];
  hasActiveFilters: boolean;
  filteredCount: number;
  totalCount: number;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: StatusFilter) => void;
  onLabelChange: (value: string) => void;
  onFromDateChange: (value: string) => void;
  onToDateChange: (value: string) => void;
  onReset: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  availableLabels,
  hasActiveFilters,
  filteredCount,
  totalCount,
  onSearchChange,
  onStatusChange,
  onLabelChange,
  onFromDateChange,
  onToDateChange,
  onReset,
}) => {
  return (
    <div className="space-y-3 rounded-lg border bg-card p-4 text-card-foreground">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))_repeat(2,minmax(9.5rem,1fr))]">
        <Input
          className="min-w-0 md:col-span-2 lg:col-span-1"
          type="search"
          placeholder="Search by #number, title, summary, or label..."
          value={filters.search}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="Search issues"
        />

        <Select
          value={filters.status}
          onValueChange={(value) => onStatusChange(value as StatusFilter)}
        >
          <SelectTrigger aria-label="Filter by status">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="open">Open</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
          </SelectContent>
        </Select>

        <Select value={filters.label} onValueChange={onLabelChange}>
          <SelectTrigger className="min-w-0 [&>span]:block [&>span]:truncate" aria-label="Filter by label">
            <SelectValue placeholder="Label" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All labels</SelectItem>
            {availableLabels.map((lbl) => (
              <SelectItem key={lbl} value={lbl}>
                {lbl}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Input
          className="min-w-0"
          type="date"
          value={filters.fromDate}
          onChange={(e) => onFromDateChange(e.target.value)}
          aria-label="From date"
          title="Created from date"
        />
        <Input
          className="min-w-0"
          type="date"
          value={filters.toDate}
          onChange={(e) => onToDateChange(e.target.value)}
          aria-label="To date"
          title="Created to date"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Showing <strong className="text-foreground">{filteredCount}</strong> of{' '}
          <strong className="text-foreground">{totalCount}</strong> issues
        </span>

        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={onReset}>
            Reset filters
          </Button>
        )}
      </div>
    </div>
  );
};

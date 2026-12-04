import {
  IssueDetail,
  IssueSummary,
  parseIssueDetail,
  parseIssueSummary,
  RawGitHubIssue,
} from './issueParser';

const SESSION_KEY = 'gh_issue_tracker_cache_v1';
const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_PERSISTED_DETAILS = 50;

interface PersistedCachePayload {
  fetchedAt: number;
  summaries: IssueSummary[];
  details: IssueDetail[];
  etag?: string;
}

interface SummaryResponsePayload {
  items?: IssueSummary[];
  rawItems?: RawGitHubIssue[];
}

interface DetailResponsePayload {
  item?: IssueDetail;
  rawItem?: RawGitHubIssue;
}

class IssueCacheStore {
  private summaries: IssueSummary[] | null = null;
  private fetchedAt = 0;
  private etag: string | undefined;
  private details = new Map<number, IssueDetail>();
  private inFlightSummaries: Promise<IssueSummary[]> | null = null;
  private inFlightDetails = new Map<number, Promise<IssueDetail>>();
  private hydratedFromSession = false;

  private hydrateFromSession(): void {
    if (this.hydratedFromSession) return;
    this.hydratedFromSession = true;

    if (typeof window === 'undefined') return;

    try {
      const raw = window.sessionStorage.getItem(SESSION_KEY);
      if (!raw) return;

      const parsed = JSON.parse(raw) as PersistedCachePayload;
      if (!Array.isArray(parsed.summaries) || typeof parsed.fetchedAt !== 'number') {
        return;
      }

      if (Date.now() - parsed.fetchedAt <= DEFAULT_TTL_MS) {
        this.summaries = parsed.summaries;
        this.fetchedAt = parsed.fetchedAt;
        this.etag = parsed.etag;
      }

      if (Array.isArray(parsed.details)) {
        for (const item of parsed.details) {
          const summary = parsed.summaries.find((summary) => summary.number === item?.number);
          if (item && summary && item.updatedAt === summary.updatedAt) {
            this.details.set(item.number, item);
          }
        }
      }
    } catch {
      // Ignore storage quota or parse errors
    }
  }

  private persistToSession(): void {
    if (typeof window === 'undefined') return;

    try {
      const detailSlice = Array.from(this.details.values()).slice(-MAX_PERSISTED_DETAILS);
      const payload: PersistedCachePayload = {
        fetchedAt: this.fetchedAt || Date.now(),
        summaries: this.summaries ?? [],
        details: detailSlice,
        etag: this.etag,
      };
      try {
        window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(payload));
      } catch {
        window.sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...payload, details: [] }));
      }
    } catch {
      // Ignore quota exceeded errors on large bodies
    }
  }

  public getCachedSummaries(allowStale = false): IssueSummary[] | null {
    this.hydrateFromSession();
    if (!this.summaries) return null;
    if (!allowStale && Date.now() - this.fetchedAt > DEFAULT_TTL_MS) {
      return null;
    }
    return this.summaries;
  }

  public getCachedDetail(issueNumber: number): IssueDetail | null {
    this.hydrateFromSession();
    const detail = this.details.get(issueNumber);
    const summary = this.summaries?.find((item) => item.number === issueNumber);
    return detail && summary && detail.updatedAt === summary.updatedAt ? detail : null;
  }

  public async getSummaries(options?: { forceRefresh?: boolean }): Promise<IssueSummary[]> {
    const forceRefresh = options?.forceRefresh ?? false;
    const cached = !forceRefresh ? this.getCachedSummaries(false) : null;
    if (cached) return cached;

    if (this.inFlightSummaries) {
      return this.inFlightSummaries;
    }

    this.inFlightSummaries = (async () => {
      try {
        const res = await fetch('/api/issues?mode=summary', {
          headers: { Accept: 'application/json', ...(this.etag ? { 'If-None-Match': this.etag } : {}) },
        });
        if (res.status === 304 && this.summaries) {
          this.fetchedAt = Date.now();
          this.persistToSession();
          return this.summaries;
        }
        if (!res.ok) {
          throw new Error(`Failed to fetch issues (${res.status})`);
        }

        const data = (await res.json()) as SummaryResponsePayload | IssueSummary[];
        let parsedSummaries: IssueSummary[];

        if (Array.isArray(data)) {
          parsedSummaries = data;
        } else if (Array.isArray(data.items)) {
          parsedSummaries = data.items;
        } else if (Array.isArray(data.rawItems)) {
          parsedSummaries = data.rawItems.map(parseIssueSummary);
        } else {
          parsedSummaries = [];
        }

        const versions = new Map(parsedSummaries.map((item) => [item.number, item.updatedAt]));
        for (const [number, detail] of this.details) {
          if (versions.get(number) !== detail.updatedAt) this.details.delete(number);
        }
        this.summaries = parsedSummaries;
        this.etag = res.headers.get('ETag') ?? undefined;
        this.fetchedAt = Date.now();
        this.persistToSession();
        return parsedSummaries;
      } finally {
        this.inFlightSummaries = null;
      }
    })();

    return this.inFlightSummaries;
  }

  public async getIssueDetail(
    issueNumber: number,
    options?: { forceRefresh?: boolean }
  ): Promise<IssueDetail> {
    const forceRefresh = options?.forceRefresh ?? false;
    const cached = !forceRefresh ? this.getCachedDetail(issueNumber) : null;
    if (cached) return cached;

    const existingPromise = this.inFlightDetails.get(issueNumber);
    if (existingPromise) {
      return existingPromise;
    }

    const promise = (async () => {
      try {
        const res = await fetch(
          `/api/issues?mode=detail&number=${encodeURIComponent(String(issueNumber))}`,
          { headers: { Accept: 'application/json' } }
        );
        if (!res.ok) {
          throw new Error(`Failed to fetch issue #${issueNumber} (${res.status})`);
        }

        const data = (await res.json()) as DetailResponsePayload | IssueDetail;
        let detail: IssueDetail;

        if ('rawItem' in data && data.rawItem) {
          detail = parseIssueDetail(data.rawItem);
        } else if ('item' in data && data.item) {
          detail = data.item;
        } else {
          detail = data as IssueDetail;
        }

        this.upsertDetail(detail);
        return detail;
      } finally {
        this.inFlightDetails.delete(issueNumber);
      }
    })();

    this.inFlightDetails.set(issueNumber, promise);
    return promise;
  }

  public upsertDetail(detail: IssueDetail): void {
    this.hydrateFromSession();
    this.details.set(detail.number, detail);

    const { cleanBody: _body, rawMeta: _meta, ...summary } = detail;
    const current = this.summaries ?? [];
    const index = current.findIndex((item) => item.number === detail.number);

    if (index >= 0) {
      const next = [...current];
      next[index] = summary;
      this.summaries = next;
    } else {
      this.summaries = [summary, ...current];
    }

    if (!this.fetchedAt) {
      this.fetchedAt = Date.now();
    }
    this.persistToSession();
  }

  public clearCache(): void {
    this.summaries = null;
    this.fetchedAt = 0;
    this.etag = undefined;
    this.details.clear();
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(SESSION_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  }
}

export const issueCache = new IssueCacheStore();

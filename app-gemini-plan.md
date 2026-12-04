# Project Specification: Public GitHub-Backed Issue Tracker & Analytics Dashboard

## 1. Tech Stack & Dependencies
- **Framework:** React 18+, TypeScript, Vite
- **Styling & UI:** Tailwind CSS, shadcn/ui (`Button`, `Input`, `Textarea`, `Badge`, `Card`, `Dialog`, `Drawer` or `Sheet`, `Select`, `Tabs`, `Table`, `Popover`, `Calendar`, `Skeleton`)
- **Markdown Rendering:** `react-markdown` + `remark-gfm` (rendered lazily only inside open detail views or preview tabs)
- **Charts:** `recharts`
- **Excel Export:** `xlsx` (SheetJS)
- **Hosting / Serverless Proxy:** Vercel (`api/issues.ts` serverless function)

## 2. Environment Variables
Configure in `.env.local` and Vercel Project Settings (NEVER prefix with `VITE_`):
- `GITHUB_TOKEN`: Fine-grained PAT with `Issues: Read and write` scoped strictly to the public tracker repo
- `GITHUB_OWNER`: GitHub username/org
- `GITHUB_REPO`: Public tracker repository name

## 3. Metadata Parser & Data Models (`src/lib/issueParser.ts`)
Each GitHub issue body may start with a hidden HTML metadata comment:
`<!-- meta: {"created_at": "2026-10-14T12:12:39+02:00", "closed_at": "2026-10-14T19:12:39+02:00"} -->`

Define two clear shapes:
1. `IssueSummary` (used by list rows, filters, charts, and default report tables):
   - `number: number`
   - `title: string`
   - `state: 'open' | 'closed'`
   - `labels: string[]`
   - `createdAt: string` (`meta.created_at ?? githubIssue.created_at`)
   - `closedAt: string | null` (`state === 'open' ? null : (meta.closed_at ?? githubIssue.closed_at)`)
   - `durationMs: number | null` (`closedAt ? new Date(closedAt).getTime() - new Date(createdAt).getTime() : null`)
   - `durationLabel: string` (e.g., `"0d 7h 0m"` or `"Open"`)
   - `excerpt: string` (plain-text snippet up to ~180 chars with HTML meta comment stripped, for quick scan only—do not parse full Markdown for every list row)
   - `hasLongBody: boolean` (`cleanBody.length > 240`)
2. `IssueDetail extends IssueSummary`:
   - `cleanBody: string` (full Markdown with `<!-- meta: ... -->` stripped)
   - `rawMeta: { created_at?: string; closed_at?: string | null }`

Implement:
- `extractMetaAndCleanBody(rawBody: string | null | undefined)`
- `parseIssueSummary(rawGithubIssue)`
- `parseIssueDetail(rawGithubIssue)`
- `serializeBodyWithMeta(cleanBody: string, meta: { created_at?: string; closed_at?: string | null })`

## 4. Serverless API Proxy (`api/issues.ts`)
Support query and payload modes cleanly so the client does not over-fetch unnecessarily:
- `GET /api/issues`:
  - Supports optional `?mode=summary` (default) vs `?mode=detail&number=123` (fetches a single issue's full body on demand).
  - Supports optional `If-None-Match` forwarding or returns a computed `ETag` from issue numbers + `updated_at` timestamps so clients can skip redundant payloads.
  - Fetches all pages (`per_page=100`) from `https://api.github.com/repos/{owner}/{repo}/issues?state=all`, filtering out pull requests (`!issue.pull_request`).
  - When `mode=summary`, returns lightweight `IssueSummary[]` objects (omitting multi-kilobyte `rawBody`/`cleanBody` strings from the collection response).
  - When `mode=detail&number=<n>`, fetches `/repos/{owner}/{repo}/issues/<n>` and returns `IssueDetail`.
- `POST /api/issues`:
  - Accepts `{ title, body, labels?, createdAt?, closedAt? }`.
  - Prepends `<!-- meta: ... -->` if `createdAt` or `closedAt` is provided, creates the issue on GitHub, closes it immediately if `closedAt` is set, and returns the created `IssueDetail`.
- `PATCH /api/issues`:
  - Accepts `{ issueNumber, state?, cleanBody?, title?, labels?, createdAt? }`.
  - When transitioning to `closed`, sets `closed_at` in `<!-- meta: ... -->` to `new Date().toISOString()` (unless explicitly supplied) and updates GitHub `state: "closed"`.
  - When reopening (`state: "open"`), clears `closed_at` (`null`) in `<!-- meta: ... -->` while preserving `created_at`, and updates GitHub `state: "open"`.
  - Returns the updated `IssueDetail`.

## 5. Clean Client Cache Layer (`src/lib/issueCache.ts`)
Build a dedicated cache store that prevents re-fetching on filter changes or tab switches:
- **In-memory cache (`Map`)** for instant synchronous reads during active sessions:
  - `summaries`: `{ items: IssueSummary[]; fetchedAt: number; etag?: string }`
  - `detailsByNumber`: `Map<number, IssueDetail>` for on-demand loaded descriptions
- **`sessionStorage` persistence** for `summaries` (and small `detailsByNumber` entries, guarded against quota errors):
  - Configurable TTL (e.g., 5 minutes) + a manual **"Refresh from GitHub"** button in the header that forces a fresh fetch.
- **On-demand description loader (`getIssueDetail(issueNumber)`):**
  1. Return immediately if already in `detailsByNumber` (memory or `sessionStorage`).
  2. Otherwise call `GET /api/issues?mode=detail&number=<issueNumber>`, cache the result, and return it.
- **Cache invalidation on write:**
  - On `POST` or `PATCH`, update both `summaries` and `detailsByNumber` in place so the UI reflects changes immediately without re-downloading all issues.

## 6. UI Views, Non-Reloading Filters, Charts & Excel Export

### A. Filter State (`src/hooks/useIssueFilters.ts` & `src/components/FilterBar.tsx`)
- Filters operate strictly on the cached `IssueSummary[]` array via `useMemo`—**zero network calls on filter change**:
  - Search query (matches `#number`, `title`, `excerpt`, or labels)
  - Status (`all` | `open` | `closed`)
  - Date range (`fromDate` – `toDate` against `createdAt`)
  - Label filter (`all` or selected label)
- Provide a **"Reset Filters"** action and show filtered vs. total issue counts.

### B. Issues List & On-Demand Detail View (`src/components/IssueList.tsx`, `IssueDetailSheet.tsx`, `CreateIssueDialog.tsx`)
- List rows show `#number`, `title`, status badge, `createdAt`, `closedAt`, `durationLabel`, and `excerpt`—no full Markdown trees mounted off-screen.
- Clicking an issue opens `IssueDetailSheet` (drawer/modal), which triggers `getIssueDetail(number)`, shows a skeleton while loading if not yet cached, and renders full Markdown via `react-markdown` + `remark-gfm`.
- Include `Close Issue` / `Reopen Issue` actions inside the detail view (and optionally quick status toggle) using `PATCH /api/issues`.
- `CreateIssueDialog` supports creating new issues or pasting historical issues with optional 24-hour ISO/local `created_at` and `closed_at` fields.

### C. Charts (`src/components/AnalyticsView.tsx`)
- Computed in `useMemo` from `filteredSummaries` (updates instantaneously when filters change; no refetch):
  - Summary metrics: Total, Open, Closed, Average Duration (`durationMs` across closed issues with valid positive durations).
  - **Tasks by Day chart:** Recharts bar/line chart grouping issues by day (`YYYY-MM-DD`) for tasks created and tasks closed.
  - **Duration by Day / Task chart:** Recharts chart showing average or per-task completion duration in hours across days.

### D. Excel Report Generator (`src/lib/exportExcel.ts`)
- Reads `filteredSummaries` directly in memory—no reload on filter change.
- Includes a checkbox option in the export bar: **"Include full descriptions (fetches missing details)"** (unchecked by default for fast export on large repos; when checked, fetches only uncached details for the filtered set before building the `.xlsx` file).
- Uses `xlsx` to generate `work-report-YYYY-MM-DD.xlsx` with:
  - `Tasks`: Issue #, Title, Status, Created At, Closed At, Duration (Hours), Duration (Label), Labels (and Description column if full descriptions were included).
  - `Daily Summary`: Date, Created Count, Closed Count, Avg Resolution Hours.
  - `Filters Applied`: Snapshot of active search, status, label, date range, and export timestamp.
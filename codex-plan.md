# GitHub-backed issue tracker

## Summary

Build the Vite, React, and TypeScript app described in app-gemini-plan.md, using the code in gemini-docs as a starting point. The dedicated GitHub issue repository and dashboard remain publicly readable. Only approved GitHub users can create or change issues.

## Implementation

- Scaffold the app at the repository root, add the specified UI, chart, Markdown, and Excel dependencies, and move the draft modules into their intended paths. Fix draft defects, including the Excel helper’s syntax error.
- Implement the Vercel API for paginated issue summaries, on-demand details, creation, and updates. Keep the GitHub token server-side, filter pull requests, validate inputs and historical timestamps, and report a partial failure if issue creation succeeds but the subsequent close fails.
- Add GitHub OAuth sign-in for editors. Check signed, expiring sessions and a server-configured GitHub account allowlist on every write request; return 401 or 403 when appropriate. Add sign-in, sign-out, and editor state to the UI.
- Parse hidden timestamp metadata into summaries and details. Cache summaries in memory and sessionStorage for five minutes; load descriptions on demand; use summary ETags and issue update timestamps to refresh or invalidate cached details.
- Implement cached, network-free filters; issue list and detail views; create and status actions; charts; and Excel export. Use the viewer’s browser timezone consistently for date filters, daily charts, and daily report rows. Fetch missing descriptions only when full-description export is selected.
- Update the README with local development, OAuth callback, allowlist, environment variables, and Vercel deployment instructions. Keep credentials out of Git.

## Interfaces

- GET /api/issues?mode=summary returns { items: IssueSummary[] }; GET /api/issues?mode=detail&number=N returns one IssueDetail. Summaries include updatedAt so cached details can be invalidated.
- POST /api/issues accepts title, body, optional labels, and optional historical creation and closure timestamps. PATCH /api/issues accepts an issue number and supported field changes, including state and optional historical timestamps. Both require an approved editor session.
- OAuth configuration uses server-side GitHub client credentials, a session signing secret, and an editor account allowlist alongside the existing GitHub repository settings.

## Verification

- Test metadata parsing, invalid dates, duration calculations, pagination, pull-request exclusion, and create/close partial failures.
- Test OAuth state and session checks, allowlist enforcement, and unauthorized write rejection.
- Test cache refresh and invalidation, filter changes without requests, browser-local day boundaries, and both Excel export modes.
- Run the build and relevant tests, then verify the empty repository, create, close, reopen, charts, and download flows through vercel dev.
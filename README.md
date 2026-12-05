# GitHub Issue Tracker

A public issue dashboard backed by a dedicated public GitHub repository. Visitors can browse, filter, chart, and export issues. Approved GitHub users can create, close, and reopen them. Descriptions load on demand; optional historical creation and closure times are stored in a hidden comment in each issue body.

## Setup

1. Create a dedicated **public GitHub repository** for tracker data. Enable Issues.
2. Create a fine-grained GitHub personal access token scoped to that repository, with **Issues: Read and write**. The token stays on the server.
3. Create a GitHub OAuth App with homepage `http://localhost:3000` and authorization callback `http://localhost:3000/api/auth/callback` for local use. Create a separate OAuth App for production with its production URL and matching callback.
4. Run `npm install`, copy `.env.example` to `.env.local`, and fill in the values. Use a random `SESSION_SECRET` of at least 32 characters. `EDITOR_GITHUB_LOGINS` is a comma-separated list of approved GitHub usernames; matching is case-insensitive. `APP_URL` must exactly match the origin used in the browser.
5. Run `make dev` to load `.env.local` and serve both Vite and the `/api` functions through Vercel CLI. You can also run `npx vercel dev` if the environment variables are already available to Vercel. Plain `npm run dev` serves only the frontend.

On a fresh tracker repository, `GET /api/issues?mode=summary` should return `{ "items": [] }`. Open the app and use **Editor sign-in** to test a permitted GitHub account. Public reads work without signing in.

## Deploy to Vercel

Import this application repository as a Vercel project using the Vite defaults: build command `npm run build`, output directory `dist`. Set all variables from `.env.example` in Vercel Project Settings, with `APP_URL` set to the final HTTPS origin and the production OAuth App credentials. The callback registered with GitHub must be `https://YOUR-DOMAIN/api/auth/callback`. Do not prefix secrets with `VITE_`.

The GitHub token can edit only the dedicated tracker repository. The server checks an approved GitHub session on every write; public users can only read. To revoke an editor, remove their username from `EDITOR_GITHUB_LOGINS` and redeploy. Sessions expire after seven days.

## Using the tracker

- Search by issue number, title, summary, or label. Filter by status, label, and an inclusive **created date** range. The issue list shows 25 matching issues per page; changing a filter returns it to page one.
- Open an issue to see its Markdown description, timestamps, and duration. Approved editors can create issues with labels and optional historical timestamps, then close or reopen them from the list or detail view.
- The **Charts & Durations** tab charts created and closed counts and average resolution hours for the filtered issues. Switch both charts between day, week, and month grouping; weeks start on Monday. Only closed issues with a positive duration contribute to duration averages.
- **Download Excel** exports every matching issue, including issues on other list pages. Select **Include full Markdown descriptions** to fetch any descriptions missing from the browser cache.

## Data and reports

The issue list and charts use summary data cached for five minutes in browser session storage. Refresh checks GitHub for changes; opening an issue fetches its full Markdown description on demand. Filters, charts, and the default Excel export use cached summaries without additional requests. The optional full-description export fetches missing descriptions and fails visibly if any requested description cannot be loaded. Date filters, chart periods, and daily reporting use the viewer's browser timezone. The workbook has **Tasks**, **Daily Summary**, and **Filters Applied** sheets.

## Development checks

Run `npm run build` for TypeScript and production bundling, and `npm test` for unit and API tests. API and OAuth end-to-end checks require valid GitHub and Vercel configuration.

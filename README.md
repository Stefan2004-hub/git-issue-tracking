## 1. Project Setup & Dependencies

Scaffold the Vite React TypeScript project and install runtime, charting, spreadsheet, and serverless type dependencies:

```bash
npm create vite@latest issue-tracker -- --template react-ts
cd issue-tracker
npm install react-markdown remark-gfm recharts xlsx lucide-react
npm install -D @vercel/node

```

Initialize Tailwind CSS and add the `shadcn/ui` components used across the app (`button`, `input`, `textarea`, `badge`, `card`, `dialog`, `sheet`, `select`, `tabs`, `skeleton`).

Place the files at these paths:

* `api/issues.ts`
* `src/lib/issueParser.ts`
* `src/lib/issueCache.ts`
* `src/lib/exportExcel.ts`
* `src/hooks/useIssueFilters.ts`
* `src/components/FilterBar.tsx`
* `src/components/IssueList.tsx`
* `src/components/IssueDetailSheet.tsx`
* `src/components/CreateIssueDialog.tsx`
* `src/components/AnalyticsView.tsx`
* `src/App.tsx`

---

## 2. GitHub Repository & Token Configuration

1. Create a dedicated public GitHub repository (for example, `project-issue-tracker`) to store the issues.
2. Generate a **Fine-grained Personal Access Token** in GitHub (`Settings` -> `Developer settings` -> `Personal access tokens` -> `Fine-grained tokens`):
* **Resource owner:** Your GitHub account or organization.
* **Repository access:** `Only select repositories` -> choose your tracker repo.
* **Repository permissions:** Set **Issues** to `Read and write` (leave other permissions as `No access`).



---

## 3. Local Development (`vercel dev`)

Create `.env.local` in the project root (keep it out of Git):

```env
GITHUB_TOKEN=github_pat_your_token_here
GITHUB_OWNER=your-github-username
GITHUB_REPO=project-issue-tracker

```

Run the Vercel local development server so both Vite and `/api/issues` execute together:

```bash
npx vercel dev

```

* `npx vercel dev` serves the React app and runs `api/issues.ts` on the same local port (plain `npm run dev` will not execute `/api/issues`).
* Verify `GET /api/issues?mode=summary` returns `{ "items": [] }` on a fresh repository.

---

## 4. Deploying to Vercel

1. Push the repository to GitHub.
2. In the Vercel dashboard, click **Add New... -> Project**, import the repository, and keep the Vite build settings (`npm run build` / `dist`).
3. Under **Environment Variables**, add:
* `GITHUB_TOKEN`
* `GITHUB_OWNER`
* `GITHUB_REPO`
*(Do not prefix these with `VITE_`, so they stay on the server inside `api/issues.ts`.)*


4. Deploy the project and open the live Vercel URL to test creating an issue, toggling `Open`/`Closed`, viewing charts, and exporting `.xlsx`.
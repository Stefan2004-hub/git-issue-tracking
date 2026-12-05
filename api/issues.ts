import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createHash } from 'node:crypto';
import { authorizeWrite } from '../src/server/session.js';
import {
  extractMetaAndCleanBody,
  type IssueMeta,
  parseIssueDetail,
  parseIssueSummary,
  type RawGitHubIssue,
  serializeBodyWithMeta,
} from '../src/lib/issueParser.js';

const GITHUB_API_BASE = 'https://api.github.com';

interface Config {
  token: string;
  owner: string;
  repo: string;
}

function getConfig(): Config | null {
  const token = process.env.GITHUB_TOKEN?.trim();
  const owner = process.env.GITHUB_OWNER?.trim();
  const repo = process.env.GITHUB_REPO?.trim();

  if (!token || !owner || !repo) {
    return null;
  }

  return { token, owner, repo };
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

function parsePositiveInt(raw: unknown): number | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

function normalizeIsoTimestamp(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function readOptionalTimestamp(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = normalizeIsoTimestamp(value);
  if (!parsed) throw new InputError(`${name} must be a valid date/time.`);
  return parsed;
}

class InputError extends Error {}

function readLabels(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 20 || value.some((item) => typeof item !== 'string' || !item.trim() || item.length > 50)) {
    throw new InputError('labels must be an array of up to 20 nonempty strings of at most 50 characters.');
  }
  return value.map((item: string) => item.trim());
}

async function fetchAllSummaries(config: Config): Promise<{
  items: ReturnType<typeof parseIssueSummary>[];
  versions: string[];
}> {
  const items: ReturnType<typeof parseIssueSummary>[] = [];
  const versions: string[] = [];

  for (let page = 1; ; page += 1) {
    const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(
      config.repo
    )}/issues?state=all&per_page=100&page=${page}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: githubHeaders(config.token),
    });

    if (!response.ok) {
      throw new Error(`GitHub list issues failed (${response.status})`);
    }

    const batch = (await response.json()) as RawGitHubIssue[];
    if (!Array.isArray(batch) || batch.length === 0) {
      break;
    }

    // GitHub's /issues endpoint includes pull requests unless filtered out
    for (const issue of batch) {
      if (issue.pull_request) continue;
      items.push(parseIssueSummary(issue));
      versions.push(`${issue.number}:${issue.updated_at ?? ''}`);
    }

    if (batch.length < 100) {
      break;
    }
  }

  return { items, versions };
}

async function fetchSingleRawIssue(
  config: Config,
  issueNumber: number
): Promise<RawGitHubIssue | null> {
  const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(
    config.repo
  )}/issues/${issueNumber}`;

  const response = await fetch(url, {
    method: 'GET',
    headers: githubHeaders(config.token),
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`GitHub get issue #${issueNumber} failed (${response.status})`);
  }

  const issue = (await response.json()) as RawGitHubIssue;
  if (issue.pull_request) {
    return null;
  }

  return issue;
}

async function handleGet(
  req: VercelRequest,
  res: VercelResponse,
  config: Config
): Promise<void> {
  const modeParam = typeof req.query.mode === 'string' ? req.query.mode : 'summary';

  if (modeParam === 'detail') {
    const issueNumber = parsePositiveInt(req.query.number);
    if (!issueNumber) {
      res.status(400).json({ error: 'Valid positive issue "number" is required for mode=detail.' });
      return;
    }

    const rawIssue = await fetchSingleRawIssue(config, issueNumber);
    if (!rawIssue) {
      res.status(404).json({ error: `Issue #${issueNumber} not found.` });
      return;
    }

    res.status(200).json(parseIssueDetail(rawIssue));
    return;
  }

  if (modeParam !== 'summary') { res.status(400).json({ error: 'mode must be summary or detail.' }); return; }

  const { items, versions } = await fetchAllSummaries(config);
  const etag = `"${createHash('sha256').update(versions.sort().join('|')).digest('hex')}"`;
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'private, no-cache');
  if (req.headers['if-none-match'] === etag) { res.status(304).end(); return; }
  res.status(200).json({ items });
}

async function handlePost(
  req: VercelRequest,
  res: VercelResponse,
  config: Config
): Promise<void> {
  const bodyObj = (req.body ?? {}) as {
    title?: unknown;
    body?: unknown;
    labels?: unknown;
    createdAt?: unknown;
    closedAt?: unknown;
  };

  const title = typeof bodyObj.title === 'string' ? bodyObj.title.trim() : '';
  if (!title) {
    res.status(400).json({ error: 'Issue "title" is required.' });
    return;
  }
  if (title.length > 256) {
    res.status(400).json({ error: 'Issue "title" exceeds 256 characters.' });
    return;
  }

  if (bodyObj.body !== undefined && typeof bodyObj.body !== 'string') throw new InputError('body must be a string.');
  const rawDescription = typeof bodyObj.body === 'string' ? bodyObj.body : '';
  const createdAt = readOptionalTimestamp(bodyObj.createdAt, 'createdAt');
  const closedAt = readOptionalTimestamp(bodyObj.closedAt, 'closedAt');
  if (closedAt && new Date(closedAt).getTime() < new Date(createdAt ?? new Date().toISOString()).getTime()) throw new InputError('closedAt cannot precede createdAt.');
  const labels = readLabels(bodyObj.labels) ?? [];

  const meta: IssueMeta = {};
  if (createdAt) meta.created_at = createdAt;
  if (closedAt) meta.closed_at = closedAt;

  const finalBody =
    Object.keys(meta).length > 0
      ? serializeBodyWithMeta(rawDescription, meta)
      : rawDescription;

  const createUrl = `${GITHUB_API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(
    config.repo
  )}/issues`;

  const createResponse = await fetch(createUrl, {
    method: 'POST',
    headers: githubHeaders(config.token),
    body: JSON.stringify({
      title,
      body: finalBody,
      ...(labels.length > 0 ? { labels } : {}),
    }),
  });

  if (!createResponse.ok) {
    throw new Error(`GitHub create issue failed (${createResponse.status})`);
  }

  let createdIssue = (await createResponse.json()) as RawGitHubIssue;

  if (closedAt) {
    const patchUrl = `${createUrl}/${createdIssue.number}`;
    try {
      const closeResponse = await fetch(patchUrl, {
        method: 'PATCH',
        headers: githubHeaders(config.token),
        body: JSON.stringify({ state: 'closed' }),
      });
      if (!closeResponse.ok) throw new Error('Close failed');
      createdIssue = (await closeResponse.json()) as RawGitHubIssue;
    } catch {
      res.status(502).json({ error: `Issue #${createdIssue.number} was created but could not be closed. Do not retry creation; close the existing issue.`, issueNumber: createdIssue.number, partial: true });
      return;
    }
  }

  res.status(201).json(parseIssueDetail(createdIssue));
}

async function handlePatch(
  req: VercelRequest,
  res: VercelResponse,
  config: Config
): Promise<void> {
  const bodyObj = (req.body ?? {}) as {
    issueNumber?: unknown;
    state?: unknown;
    title?: unknown;
    cleanBody?: unknown;
    labels?: unknown;
    createdAt?: unknown;
    closedAt?: unknown;
  };

  const issueNumber = parsePositiveInt(bodyObj.issueNumber);
  if (!issueNumber) {
    res.status(400).json({ error: 'Valid positive "issueNumber" is required.' });
    return;
  }

  const currentIssue = await fetchSingleRawIssue(config, issueNumber);
  if (!currentIssue) {
    res.status(404).json({ error: `Issue #${issueNumber} not found.` });
    return;
  }

  const existingParsed = extractMetaAndCleanBody(currentIssue.body);
  if (bodyObj.state !== undefined && bodyObj.state !== 'open' && bodyObj.state !== 'closed') throw new InputError('state must be open or closed.');
  if (bodyObj.cleanBody !== undefined && typeof bodyObj.cleanBody !== 'string') throw new InputError('cleanBody must be a string.');
  if (bodyObj.title !== undefined && (typeof bodyObj.title !== 'string' || !bodyObj.title.trim() || bodyObj.title.length > 256)) throw new InputError('title must be a nonempty string of at most 256 characters.');
  const labels = readLabels(bodyObj.labels);
  const nextState: 'open' | 'closed' =
    bodyObj.state === 'closed' || bodyObj.state === 'open'
      ? bodyObj.state
      : currentIssue.state === 'closed'
      ? 'closed'
      : 'open';

  const nextCleanBody =
    typeof bodyObj.cleanBody === 'string'
      ? extractMetaAndCleanBody(bodyObj.cleanBody).cleanBody
      : existingParsed.cleanBody;

  const explicitCreatedAt = readOptionalTimestamp(bodyObj.createdAt, 'createdAt');
  const explicitClosedAt = readOptionalTimestamp(bodyObj.closedAt, 'closedAt');
  const nextMeta: IssueMeta = {
    ...existingParsed.meta,
    created_at:
      explicitCreatedAt ?? existingParsed.meta.created_at ?? currentIssue.created_at,
  };

  if (nextState === 'closed') {
    if (explicitClosedAt) {
      nextMeta.closed_at = explicitClosedAt;
    } else if (currentIssue.state !== 'closed') {
      nextMeta.closed_at = new Date().toISOString();
    } else if (!nextMeta.closed_at) {
      nextMeta.closed_at = currentIssue.closed_at ?? new Date().toISOString();
    }
  } else {
    if (explicitClosedAt) throw new InputError('closedAt requires a closed issue.');
    nextMeta.closed_at = null;
  }
  if (nextMeta.closed_at && new Date(nextMeta.closed_at).getTime() < new Date(nextMeta.created_at!).getTime()) throw new InputError('closedAt cannot precede createdAt.');

  const serializedBody = serializeBodyWithMeta(nextCleanBody, nextMeta);

  const updatePayload: Record<string, unknown> = {
    state: nextState,
    body: serializedBody,
  };

  if (typeof bodyObj.title === 'string' && bodyObj.title.trim()) {
    updatePayload.title = bodyObj.title.trim();
  }

  if (labels) updatePayload.labels = labels;

  const patchUrl = `${GITHUB_API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(
    config.repo
  )}/issues/${issueNumber}`;

  const patchResponse = await fetch(patchUrl, {
    method: 'PATCH',
    headers: githubHeaders(config.token),
    body: JSON.stringify(updatePayload),
  });

  if (!patchResponse.ok) {
    throw new Error(`GitHub patch issue #${issueNumber} failed (${patchResponse.status})`);
  }

  const updatedIssue = (await patchResponse.json()) as RawGitHubIssue;
  res.status(200).json(parseIssueDetail(updatedIssue));
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const config = getConfig();
  if (!config) {
    res.status(500).json({
      error: 'Missing GITHUB_TOKEN, GITHUB_OWNER, or GITHUB_REPO environment variables.',
    });
    return;
  }

  try {
    switch (req.method) {
      case 'GET':
        await handleGet(req, res, config);
        return;
      case 'POST':
        if (!authorizeWrite(req, res)) return;
        await handlePost(req, res, config);
        return;
      case 'PATCH':
        if (!authorizeWrite(req, res)) return;
        await handlePatch(req, res, config);
        return;
      default:
        res.setHeader('Allow', 'GET, POST, PATCH');
        res.status(405).json({ error: `Method ${req.method ?? 'UNKNOWN'} not allowed.` });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    res.status(err instanceof InputError ? 400 : 502).json({ error: err instanceof InputError ? message : 'GitHub request failed. Please try again.' });
  }
}

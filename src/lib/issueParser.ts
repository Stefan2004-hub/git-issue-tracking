export interface IssueMeta {
  created_at?: string;
  closed_at?: string | null;
}

export interface RawGitHubIssue {
  number: number;
  title: string;
  state: 'open' | 'closed' | string;
  body?: string | null;
  created_at: string;
  closed_at?: string | null;
  updated_at?: string;
  labels?: Array<string | { name?: string | null }>;
  pull_request?: unknown;
}

export interface IssueSummary {
  number: number;
  title: string;
  state: 'open' | 'closed';
  labels: string[];
  createdAt: string;
  closedAt: string | null;
  durationMs: number | null;
  durationLabel: string;
  excerpt: string;
  hasLongBody: boolean;
  updatedAt: string;
}

export interface IssueDetail extends IssueSummary {
  cleanBody: string;
  rawMeta: IssueMeta;
}

const META_COMMENT_REGEX = /^\s*<!--\s*meta:\s*(\{[\s\S]*?\})\s*-->\s*/i;

function normalizeLabels(labels?: RawGitHubIssue['labels']): string[] {
  if (!Array.isArray(labels)) return [];
  return labels
    .map((label) => (typeof label === 'string' ? label : label?.name ?? ''))
    .map((name) => name.trim())
    .filter(Boolean);
}

function toValidIsoDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function extractMetaAndCleanBody(rawBody: string | null | undefined): {
  meta: IssueMeta;
  cleanBody: string;
} {
  const source = typeof rawBody === 'string' ? rawBody : '';
  const match = META_COMMENT_REGEX.exec(source);

  if (!match) {
    return { meta: {}, cleanBody: source };
  }

  let parsedMeta: IssueMeta = {};
  try {
    const candidate = JSON.parse(match[1]) as Record<string, unknown>;
    const createdAt = toValidIsoDate(candidate.created_at);
    const closedAt =
      candidate.closed_at === null ? null : toValidIsoDate(candidate.closed_at);

    parsedMeta = {
      ...(createdAt ? { created_at: createdAt } : {}),
      ...(candidate.closed_at === null || closedAt ? { closed_at: closedAt } : {}),
    };
  } catch {
    parsedMeta = {};
  }

  const cleanBody = source.slice(match[0].length);
  return { meta: parsedMeta, cleanBody };
}

export function serializeBodyWithMeta(cleanBody: string, meta: IssueMeta): string {
  const strippedBody = extractMetaAndCleanBody(cleanBody).cleanBody.trimStart();

  const payload: IssueMeta = {};
  if (meta.created_at) {
    payload.created_at = meta.created_at;
  }
  if (meta.closed_at !== undefined) {
    payload.closed_at = meta.closed_at;
  }

  const hasMetaKeys = Object.keys(payload).length > 0;
  if (!hasMetaKeys) {
    return strippedBody;
  }

  const comment = `<!-- meta: ${JSON.stringify(payload)} -->`;
  return strippedBody ? `${comment}\n${strippedBody}` : comment;
}

export function computeDurationMs(
  createdAt: string,
  closedAt: string | null,
  state: 'open' | 'closed'
): number | null {
  if (state === 'open' || !closedAt) return null;

  const startMs = new Date(createdAt).getTime();
  const endMs = new Date(closedAt).getTime();

  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return null;
  }

  return endMs - startMs;
}

export function formatDuration(durationMs: number | null): string {
  if (durationMs === null) return 'Open';
  if (durationMs === 0) return '0d 0h 0m';

  const totalMinutes = Math.floor(durationMs / 60_000);
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;

  return `${days}d ${hours}h ${minutes}m`;
}

function createExcerpt(cleanBody: string, maxLength = 180): string {
  const plainText = cleanBody
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>#-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (plainText.length <= maxLength) return plainText;
  return `${plainText.slice(0, maxLength).trimEnd()}…`;
}

export function parseIssueDetail(raw: RawGitHubIssue): IssueDetail {
  const state: 'open' | 'closed' = raw.state === 'closed' ? 'closed' : 'open';
  const { meta, cleanBody } = extractMetaAndCleanBody(raw.body);

  const createdAt =
    meta.created_at ?? toValidIsoDate(raw.created_at) ?? raw.created_at;
  const closedAt =
    state === 'open'
      ? null
      : (meta.closed_at ??
        (raw.closed_at ? toValidIsoDate(raw.closed_at) ?? raw.closed_at : null));

  const durationMs = computeDurationMs(createdAt, closedAt, state);

  return {
    number: raw.number,
    title: raw.title,
    state,
    labels: normalizeLabels(raw.labels),
    createdAt,
    closedAt,
    durationMs,
    durationLabel: durationMs === null && state === 'closed' ? 'Unknown' : formatDuration(durationMs),
    excerpt: createExcerpt(cleanBody),
    hasLongBody: cleanBody.length > 240,
    updatedAt: raw.updated_at ?? raw.created_at,
    cleanBody,
    rawMeta: meta,
  };
}

export function parseIssueSummary(raw: RawGitHubIssue): IssueSummary {
  const detail = parseIssueDetail(raw);
  const { cleanBody: _body, rawMeta: _meta, ...summary } = detail;
  return summary;
}

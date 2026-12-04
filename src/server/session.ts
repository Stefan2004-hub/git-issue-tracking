import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const SESSION_COOKIE = 'issue_editor_session';
const STATE_COOKIE = 'issue_oauth_state';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

function secret(): string {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters.');
  return value;
}

function sign(value: string): string {
  return createHmac('sha256', secret()).update(value).digest('base64url');
}

function readCookie(req: VercelRequest, name: string): string | undefined {
  const header = req.headers.cookie ?? '';
  return header.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

function isSecure(): boolean {
  return process.env.APP_URL?.startsWith('https://') ?? false;
}

function cookie(name: string, value: string, maxAge: number): string {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isSecure() ? '; Secure' : ''}`;
}

export function appUrl(): string {
  const value = process.env.APP_URL;
  if (!value || !/^https?:\/\//.test(value)) throw new Error('APP_URL must be an absolute HTTP(S) URL.');
  return value.replace(/\/$/, '');
}

export function setState(res: VercelResponse): string {
  const state = randomBytes(32).toString('base64url');
  res.setHeader('Set-Cookie', cookie(STATE_COOKIE, `${state}.${sign(state)}`, 600));
  return state;
}

export function consumeState(req: VercelRequest, res: VercelResponse, supplied: string): boolean {
  res.setHeader('Set-Cookie', cookie(STATE_COOKIE, '', 0));
  const [state, signature] = (readCookie(req, STATE_COOKIE) ?? '').split('.');
  return !!state && !!signature && !!supplied && state === supplied && secureEqual(signature, sign(state));
}

function secureEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export interface EditorSession { login: string; expires: number }

export function setSession(res: VercelResponse, login: string): void {
  const payload = Buffer.from(JSON.stringify({ login: login.toLowerCase(), expires: Date.now() + SESSION_MS })).toString('base64url');
  const existing = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(existing) ? existing : existing ? [String(existing)] : []), cookie(SESSION_COOKIE, `${payload}.${sign(payload)}`, SESSION_MS / 1000)]);
}

export function clearSession(res: VercelResponse): void {
  res.setHeader('Set-Cookie', cookie(SESSION_COOKIE, '', 0));
}

export function isAllowed(login: string): boolean {
  const allowed = (process.env.EDITOR_GITHUB_LOGINS ?? '').split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(login.toLowerCase());
}

export function getSession(req: VercelRequest): EditorSession | null {
  try {
    const [payload, signature] = (readCookie(req, SESSION_COOKIE) ?? '').split('.');
    if (!payload || !signature || !secureEqual(signature, sign(payload))) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString()) as EditorSession;
    if (typeof data.login !== 'string' || typeof data.expires !== 'number' || data.expires <= Date.now()) return null;
    return data;
  } catch { return null; }
}

export function authorizeWrite(req: VercelRequest, res: VercelResponse): boolean {
  const session = getSession(req);
  if (!session) { res.status(401).json({ error: 'Sign in with GitHub to edit issues.' }); return false; }
  if (!isAllowed(session.login)) { res.status(403).json({ error: 'This GitHub account is not approved to edit issues.' }); return false; }
  const origin = req.headers.origin;
  if (origin && origin !== appUrl()) { res.status(403).json({ error: 'Request origin is not allowed.' }); return false; }
  return true;
}

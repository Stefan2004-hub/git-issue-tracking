import type { VercelRequest, VercelResponse } from '@vercel/node';
import { appUrl, consumeState, isAllowed, setSession } from '../../src/server/session.js';
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET') { res.status(405).end(); return; }
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  if (!code || !consumeState(req, res, state)) { res.status(400).json({ error: 'Invalid OAuth state.' }); return; }
  try {
    const response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: process.env.GITHUB_OAUTH_CLIENT_ID, client_secret: process.env.GITHUB_OAUTH_CLIENT_SECRET, code, redirect_uri: `${appUrl()}/api/auth/callback` }),
    });
    if (!response.ok) throw new Error('OAuth token exchange failed');
    const token = (await response.json()) as { access_token?: string };
    if (!token.access_token) throw new Error('OAuth token missing');
    const userResponse = await fetch('https://api.github.com/user', { headers: { Authorization: `Bearer ${token.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'github-issue-tracker' } });
    if (!userResponse.ok) throw new Error('Could not retrieve GitHub user');
    const user = (await userResponse.json()) as { login?: string };
    if (!user.login || !isAllowed(user.login)) { res.redirect(302, `${appUrl()}/?auth=denied`); return; }
    setSession(res, user.login);
    res.redirect(302, appUrl());
  } catch { res.redirect(302, `${appUrl()}/?auth=failed`); }
}

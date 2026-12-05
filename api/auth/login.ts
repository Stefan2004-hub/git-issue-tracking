import type { VercelRequest, VercelResponse } from '@vercel/node';
import { appUrl, setState } from '../../src/server/session.js';
export default function handler(req: VercelRequest, res: VercelResponse): void {
  if (req.method !== 'GET') { res.status(405).end(); return; }
  const clientId = process.env.GITHUB_OAUTH_CLIENT_ID;
  if (!clientId) { res.status(500).json({ error: 'GitHub OAuth is not configured.' }); return; }
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', `${appUrl()}/api/auth/callback`);
  url.searchParams.set('scope', 'read:user');
  url.searchParams.set('state', setState(res));
  res.redirect(302, url.toString());
}

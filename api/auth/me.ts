import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSession, isAllowed } from '../../src/server/session.js';
export default function handler(req: VercelRequest, res: VercelResponse): void {
  if (req.method !== 'GET') { res.status(405).end(); return; }
  const session = getSession(req);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ editor: session && isAllowed(session.login) ? { login: session.login } : null });
}

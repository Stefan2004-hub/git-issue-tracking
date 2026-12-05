import type { VercelRequest, VercelResponse } from '@vercel/node';
import { appUrl, clearSession } from '../../src/server/session.js';
export default function handler(req: VercelRequest, res: VercelResponse): void {
  if (req.method !== 'POST') { res.status(405).end(); return; }
  if (req.headers.origin && req.headers.origin !== appUrl()) { res.status(403).end(); return; }
  clearSession(res);
  res.status(200).json({ editor: null });
}

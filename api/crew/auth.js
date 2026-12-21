import crypto from 'node:crypto';
import { getAdminAuth, getAdminDb } from '../_lib/firebaseAdmin.js';

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const body = parseBody(req);
  const token = typeof body.token === 'string' ? body.token.trim() : '';

  if (!token || token.length < 8 || token.length > 128) {
    return res.status(400).json({ error: 'Invalid crew pass token.', status: 'invalid' });
  }

  try {
    const adminDb = getAdminDb();
    const passSnap = await adminDb.collection('crewPasses').doc(token).get();

    if (!passSnap.exists) {
      return res.status(404).json({ error: 'Crew pass not found.', status: 'invalid' });
    }

    const passData = passSnap.data() || {};

    if (passData.revoked) {
      return res.status(403).json({ error: 'Crew pass has been revoked.', status: 'revoked' });
    }

    const now = Date.now();
    const expiresAt = typeof passData.expiresAt === 'number'
      ? passData.expiresAt
      : now + 24 * 60 * 60 * 1000;

    if (expiresAt <= now) {
      return res.status(403).json({ error: 'Crew pass has expired.', status: 'expired' });
    }

    if (!passData.sessionId || typeof passData.sessionId !== 'string') {
      return res.status(500).json({ error: 'Crew pass is misconfigured.', status: 'invalid' });
    }

    const uid = `crew_${crypto.randomUUID()}`;
    const adminAuth = getAdminAuth();
    const customToken = await adminAuth.createCustomToken(uid, {
      crewAccess: true,
      crewSessionId: passData.sessionId,
      crewToken: token,
      accessExpiresAt: expiresAt,
    });

    return res.status(200).json({
      customToken,
      sessionId: passData.sessionId,
      sessionName: passData.sessionName || null,
      expiresAt,
    });
  } catch (err) {
    console.error('Error minting crew custom token:', err);
    return res.status(500).json({ error: 'Failed to verify crew pass.', status: 'error' });
  }
}

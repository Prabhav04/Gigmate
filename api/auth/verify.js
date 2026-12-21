import crypto from 'node:crypto';
import { getAdminAuth } from '../_lib/firebaseAdmin.js';

function sha256(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function isTokenValid(submittedToken, configuredTokens) {
  const submittedHash = sha256(submittedToken);
  let matched = false;

  for (const validToken of configuredTokens) {
    const validHash = sha256(validToken);
    if (crypto.timingSafeEqual(submittedHash, validHash)) {
      matched = true;
    }
  }

  return matched;
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

  const rawTokens = process.env.BAND_ACCESS_TOKENS || '';
  const configuredTokens = rawTokens
    .split(',')
    .map((t) => t.trim().replace(/^(['"])(.*)\1$/, '$2').trim())
    .filter(Boolean);

  if (configuredTokens.length === 0) {
    return res.status(500).json({ error: 'Server auth is not configured.' });
  }

  const body = parseBody(req);
  const token = typeof body.token === 'string' ? body.token.trim() : '';

  if (!token) {
    return res.status(400).json({ error: 'Access token is required.' });
  }

  if (!isTokenValid(token, configuredTokens)) {
    await sleep(400);
    return res.status(401).json({ error: 'Invalid access token.' });
  }

  try {
    const rawTtl = Number(process.env.ACCESS_TTL_HOURS || 72);
    const ttlHours = Number.isFinite(rawTtl) && rawTtl > 0 ? rawTtl : 72;
    const expiresAt = Date.now() + Math.round(ttlHours * 60 * 60 * 1000);
    const tokenVersion = Number(process.env.TOKEN_VERSION || 1);

    const uid = `band_${crypto.randomUUID()}`;
    const adminAuth = getAdminAuth();
    const customToken = await adminAuth.createCustomToken(uid, {
      bandAccess: true,
      accessExpiresAt: expiresAt,
      tokenVersion: Number.isFinite(tokenVersion) ? tokenVersion : 1,
    });

    return res.status(200).json({
      customToken,
      expiresAt,
    });
  } catch (err) {
    console.error('Error minting band custom token:', err);
    return res.status(500).json({ error: 'Failed to issue session token.' });
  }
}

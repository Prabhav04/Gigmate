import crypto from 'node:crypto';

function cleanEnvValue(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
}

function getServiceAccount() {
  const projectId = cleanEnvValue(process.env.FIREBASE_PROJECT_ID);
  const clientEmail = cleanEnvValue(process.env.FIREBASE_CLIENT_EMAIL);
  const privateKey = cleanEnvValue(process.env.FIREBASE_PRIVATE_KEY)
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      'Missing Firebase Admin credentials. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY.'
    );
  }

  return { projectId, clientEmail, privateKey };
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signJwt(payload, privateKey) {
  const header = { alg: 'RS256', typ: 'JWT' };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const unsigned = `${encodedHeader}.${encodedPayload}`;

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = base64UrlEncode(signer.sign(privateKey));

  return `${unsigned}.${signature}`;
}

export function createFirebaseCustomToken(uid, claims = {}) {
  const { clientEmail, privateKey } = getServiceAccount();
  const nowSec = Math.floor(Date.now() / 1000);

  const payload = {
    iss: clientEmail,
    sub: clientEmail,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: nowSec,
    exp: nowSec + 3600,
    uid,
    claims,
  };

  return signJwt(payload, privateKey);
}

let cachedAccessToken = null;
let cachedAccessTokenExpMs = 0;

async function getGoogleAccessToken() {
  if (cachedAccessToken && Date.now() < cachedAccessTokenExpMs - 60_000) {
    return cachedAccessToken;
  }

  const { clientEmail, privateKey } = getServiceAccount();
  const nowSec = Math.floor(Date.now() / 1000);

  const assertion = signJwt(
    {
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    },
    privateKey
  );

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`Failed to obtain Google OAuth token: ${data.error_description || res.status}`);
  }

  cachedAccessToken = data.access_token;
  cachedAccessTokenExpMs = Date.now() + Number(data.expires_in || 3600) * 1000;
  return cachedAccessToken;
}

function decodeFirestoreValue(field) {
  if (!field || typeof field !== 'object') return undefined;
  if ('stringValue' in field) return field.stringValue;
  if ('booleanValue' in field) return field.booleanValue;
  if ('integerValue' in field) return Number(field.integerValue);
  if ('doubleValue' in field) return Number(field.doubleValue);
  if ('nullValue' in field) return null;
  if ('timestampValue' in field) return Date.parse(field.timestampValue);
  return undefined;
}

export async function getFirestoreDoc(collectionPath, docId) {
  const { projectId } = getServiceAccount();
  const accessToken = await getGoogleAccessToken();

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${collectionPath}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 404) {
    return null;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Firestore REST error (${res.status}): ${data.error?.message || 'unknown'}`);
  }

  const fields = data.fields || {};
  const decoded = {};
  for (const [key, value] of Object.entries(fields)) {
    decoded[key] = decodeFirestoreValue(value);
  }
  return decoded;
}

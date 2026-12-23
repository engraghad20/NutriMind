import crypto from 'crypto';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export interface DecodedFirebaseIdToken {
  uid: string;
  sub: string;
  aud: string;
  iss: string;
  exp: number;
  iat: number;
  auth_time?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

interface CertCache {
  certs: Record<string, string>;
  fetchedAt: number;
  expiresAt: number;
}

let certCache: CertCache | null = null;
let inflightCertsPromise: Promise<Record<string, string>> | null = null;

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  const parsed = match ? Number(match[1]) : 3600;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 3600;
}

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && now < certCache.expiresAt) {
    return certCache.certs;
  }
  if (inflightCertsPromise) {
    return inflightCertsPromise;
  }

  inflightCertsPromise = (async () => {
    const res = await fetch(GOOGLE_CERTS_URL, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Unable to fetch Google public keys (HTTP ${res.status}).`);
    }
    const certs = (await res.json()) as Record<string, string>;
    const maxAgeSec = parseMaxAgeSeconds(res.headers.get('cache-control'));
    certCache = {
      certs,
      fetchedAt: Date.now(),
      expiresAt: Date.now() + maxAgeSec * 1000,
    };
    return certs;
  })();

  try {
    return await inflightCertsPromise;
  } finally {
    inflightCertsPromise = null;
  }
}

function decodeBase64UrlJson<T>(segment: string): T {
  const json = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(json) as T;
}

export const adminAuth = {
  async verifyIdToken(idToken: string): Promise<DecodedFirebaseIdToken> {
    const raw = String(idToken || '').trim();
    const parts = raw.split('.');
    if (parts.length !== 3) {
      throw new Error('Malformed Firebase ID token.');
    }

    const [headerB64, payloadB64, sigB64] = parts;
    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      throw new Error('Unsupported Firebase ID token header.');
    }

    let certs = await getGooglePublicCerts(false);
    let certPem = certs[header.kid];
    if (!certPem && (!certCache || Date.now() - certCache.fetchedAt > 60_000)) {
      certs = await getGooglePublicCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) {
      throw new Error('Unknown Firebase ID token signing key.');
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const isValidSig = verifier.verify(certPem, Buffer.from(sigB64, 'base64url'));
    if (!isValidSig) {
      throw new Error('Invalid Firebase ID token signature.');
    }

    const payload = decodeBase64UrlJson<Record<string, unknown>>(payloadB64);
    const nowSec = Math.floor(Date.now() / 1000);
    const projectId = firebaseConfig.projectId;

    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
      throw new Error('Firebase ID token has expired.');
    }
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
      throw new Error('Firebase ID token issued-at time is invalid.');
    }
    if (
      payload.auth_time !== undefined &&
      (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 300)
    ) {
      throw new Error('Firebase ID token auth_time is invalid.');
    }
    if (payload.aud !== projectId) {
      throw new Error('Firebase ID token audience mismatch.');
    }
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      throw new Error('Firebase ID token issuer mismatch.');
    }
    if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
      throw new Error('Firebase ID token subject is missing.');
    }

    return {
      uid: payload.sub,
      sub: payload.sub,
      aud: payload.aud,
      iss: payload.iss,
      exp: payload.exp,
      iat: payload.iat,
      auth_time: typeof payload.auth_time === 'number' ? payload.auth_time : undefined,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      email_verified: Boolean(payload.email_verified),
      name: typeof payload.name === 'string' ? payload.name : undefined,
      picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    };
  },
};

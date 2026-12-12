/**
 * OIDC + PKCE + Signed HttpOnly Session Cookie helpers for VedGupta SSO (sso.vedgupta.in).
 */

export const SESSION_COOKIE_NAME = 'indepth_session';
export const HINT_COOKIE_NAME = 'indepth_has_session';
export const OAUTH_TX_COOKIE_NAME = 'indepth_oauth_tx';
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const OAUTH_TX_TTL_SECONDS = 10 * 60; // 10 minutes

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function getOidcConfig(env) {
  const issuer = String(env?.SSO_ISSUER || 'https://sso.vedgupta.in/api/auth')
    .trim()
    .replace(/\/+$/, '');
  return {
    issuer,
    authorizationEndpoint: `${issuer}/oauth2/authorize`,
    tokenEndpoint: `${issuer}/oauth2/token`,
    userinfoEndpoint: `${issuer}/oauth2/userinfo`,
    endSessionEndpoint: `${issuer}/oauth2/end-session`
  };
}

export function isAuthConfigured(env) {
  return Boolean(
    env &&
      typeof env.SSO_CLIENT_ID === 'string' &&
      env.SSO_CLIENT_ID.trim() &&
      typeof env.SESSION_SECRET === 'string' &&
      env.SESSION_SECRET.trim()
  );
}

export function toBase64Url(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function fromBase64Url(str) {
  const padded = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const b64 = padded + '='.repeat(padLen);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function randomBase64Url(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export async function computeCodeChallenge(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(String(verifier)));
  return toBase64Url(new Uint8Array(digest));
}

export function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signToken(payload, secret) {
  const payloadJson = JSON.stringify(payload);
  const body = toBase64Url(encoder.encode(payloadJson));
  const key = await importHmacKey(secret);
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
  const sig = toBase64Url(new Uint8Array(sigBuf));
  return `${body}.${sig}`;
}

export async function verifyToken(token, secret) {
  if (typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  try {
    const key = await importHmacKey(secret);
    const expectedBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
    const expectedSig = toBase64Url(new Uint8Array(expectedBuf));
    if (!constantTimeEqual(sig, expectedSig)) return null;

    const payload = JSON.parse(decoder.decode(fromBase64Url(body)));
    if (!payload || typeof payload !== 'object') return null;
    if (typeof payload.exp === 'number' && Math.floor(Date.now() / 1000) >= payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(request) {
  const header = request?.headers?.get?.('Cookie') || '';
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(val);
    } catch {
      cookies[name] = val;
    }
  }
  return cookies;
}

export function isHttpsRequest(request) {
  try {
    const url = new URL(request.url);
    return url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildSetCookie(name, value, options = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path || '/'}`);
  if (typeof options.maxAge === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`);
  }
  if (options.httpOnly !== false) {
    parts.push('HttpOnly');
  }
  parts.push(`SameSite=${options.sameSite || 'Lax'}`);
  if (options.secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildHintCookie(present, secure) {
  return buildSetCookie(HINT_COOKIE_NAME, present ? '1' : '', {
    maxAge: present ? SESSION_TTL_SECONDS : 0,
    httpOnly: false,
    sameSite: 'Lax',
    path: '/',
    secure
  });
}

export function sanitizeReturnTo(raw) {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return '/';
  if (trimmed.startsWith('//')) return '/';
  if (trimmed.includes('\\')) return '/';
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return '/';
  }
  return trimmed;
}

export function appendQueryParam(relativeUrl, key, value) {
  const safe = sanitizeReturnTo(relativeUrl);
  const hashIdx = safe.indexOf('#');
  const beforeHash = hashIdx >= 0 ? safe.slice(0, hashIdx) : safe;
  const hash = hashIdx >= 0 ? safe.slice(hashIdx) : '';
  const sep = beforeHash.includes('?') ? '&' : '?';
  return `${beforeHash}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}${hash}`;
}

export function decodeJwtPayload(jwt) {
  if (typeof jwt !== 'string') return null;
  const parts = jwt.split('.');
  if (parts.length < 2) return null;
  try {
    return JSON.parse(decoder.decode(fromBase64Url(parts[1])));
  } catch {
    return null;
  }
}

export async function getSession(request, env) {
  if (!env?.SESSION_SECRET) return null;
  const cookies = parseCookies(request);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  const payload = await verifyToken(token, env.SESSION_SECRET);
  if (!payload || typeof payload.sub !== 'string' || !payload.sub) return null;
  return {
    sub: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    name: typeof payload.name === 'string' ? payload.name : null,
    picture: typeof payload.picture === 'string' ? payload.picture : null,
    exp: payload.exp
  };
}

export function jsonResponse(body, status = 200, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store, private');
  return new Response(JSON.stringify(body), { status, headers });
}

export function redirectResponse(location, status = 302, setCookies = []) {
  const headers = new Headers();
  headers.set('Location', location);
  headers.set('Cache-Control', 'no-store, private');
  for (const cookie of setCookies) {
    headers.append('Set-Cookie', cookie);
  }
  return new Response(null, { status, headers });
}

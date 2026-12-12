/**
 * Signed HttpOnly session & OAuth transaction cookie policy + safe return URL helpers.
 */

import { computeCodeChallenge, randomBase64Url, signToken, verifyToken } from './crypto.js';
import { isHttpsRequest } from './http.js';

export const SESSION_COOKIE_NAME = 'indepth_session';
export const HINT_COOKIE_NAME = 'indepth_has_session';
export const OAUTH_TX_COOKIE_NAME = 'indepth_oauth_tx';
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const OAUTH_TX_TTL_SECONDS = 10 * 60; // 10 minutes

export function isAuthConfigured(env) {
  return Boolean(
    env &&
      typeof env.SSO_CLIENT_ID === 'string' &&
      env.SSO_CLIENT_ID.trim() &&
      typeof env.SESSION_SECRET === 'string' &&
      env.SESSION_SECRET.trim()
  );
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

export async function createSessionCookies(user, secret, request) {
  const secure = isHttpsRequest(request);
  const now = Math.floor(Date.now() / 1000);
  const token = await signToken(
    {
      sub: user.sub,
      email: user.email,
      name: user.name,
      picture: user.picture,
      iat: now,
      exp: now + SESSION_TTL_SECONDS
    },
    secret
  );

  return [
    buildSetCookie(SESSION_COOKIE_NAME, token, {
      maxAge: SESSION_TTL_SECONDS,
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      secure
    }),
    buildHintCookie(true, secure)
  ];
}

export function clearSessionCookies(request) {
  const secure = isHttpsRequest(request);
  return [
    buildSetCookie(SESSION_COOKIE_NAME, '', {
      maxAge: 0,
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      secure
    }),
    buildHintCookie(false, secure)
  ];
}

export async function createOAuthTransaction(returnTo, secret, request) {
  const state = randomBase64Url(24);
  const nonce = randomBase64Url(24);
  const codeVerifier = randomBase64Url(32);
  const codeChallenge = await computeCodeChallenge(codeVerifier);
  const exp = Math.floor(Date.now() / 1000) + OAUTH_TX_TTL_SECONDS;

  const txToken = await signToken({ state, nonce, codeVerifier, returnTo, exp }, secret);
  const cookie = buildSetCookie(OAUTH_TX_COOKIE_NAME, txToken, {
    maxAge: OAUTH_TX_TTL_SECONDS,
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: isHttpsRequest(request)
  });

  return { state, nonce, codeVerifier, codeChallenge, cookie };
}

export function clearOAuthTxCookie(request) {
  return buildSetCookie(OAUTH_TX_COOKIE_NAME, '', {
    maxAge: 0,
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: isHttpsRequest(request)
  });
}

export async function readOAuthTransaction(request, secret) {
  const cookies = parseCookies(request);
  const txToken = cookies[OAUTH_TX_COOKIE_NAME];
  if (!txToken) return null;
  return verifyToken(txToken, secret);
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

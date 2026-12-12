import {
  OAUTH_TX_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  appendQueryParam,
  buildHintCookie,
  buildSetCookie,
  constantTimeEqual,
  decodeJwtPayload,
  getOidcConfig,
  isAuthConfigured,
  isHttpsRequest,
  parseCookies,
  redirectResponse,
  sanitizeReturnTo,
  signToken,
  verifyToken
} from '../../lib/auth.js';
import { ensureSchema, isDbConfigured, tursoExecute } from '../../lib/turso.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const reqUrl = new URL(request.url);
  const secure = isHttpsRequest(request);

  const clearTxCookie = buildSetCookie(OAUTH_TX_COOKIE_NAME, '', {
    maxAge: 0,
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure
  });

  if (!isAuthConfigured(env)) {
    return redirectResponse(appendQueryParam('/', 'auth_error', 'not_configured'), 302, [clearTxCookie]);
  }

  const cookies = parseCookies(request);
  const txToken = cookies[OAUTH_TX_COOKIE_NAME];
  const tx = txToken ? await verifyToken(txToken, env.SESSION_SECRET) : null;
  const returnTo = sanitizeReturnTo(tx?.returnTo);

  const errorParam = reqUrl.searchParams.get('error');
  if (errorParam) {
    return redirectResponse(appendQueryParam(returnTo, 'auth_error', errorParam), 302, [clearTxCookie]);
  }

  const code = reqUrl.searchParams.get('code');
  const state = reqUrl.searchParams.get('state');
  if (!tx || !code || !state || !constantTimeEqual(String(state), String(tx.state || ''))) {
    return redirectResponse(appendQueryParam(returnTo, 'auth_error', 'invalid_state'), 302, [clearTxCookie]);
  }

  const oidc = getOidcConfig(env);
  const redirectUri = (env.SSO_REDIRECT_URI && env.SSO_REDIRECT_URI.trim()) || `${reqUrl.origin}/api/auth/callback`;

  const bodyParams = new URLSearchParams();
  bodyParams.set('grant_type', 'authorization_code');
  bodyParams.set('code', code);
  bodyParams.set('redirect_uri', redirectUri);
  bodyParams.set('client_id', env.SSO_CLIENT_ID.trim());
  bodyParams.set('code_verifier', tx.codeVerifier);
  if (typeof env.SSO_CLIENT_SECRET === 'string' && env.SSO_CLIENT_SECRET.trim()) {
    bodyParams.set('client_secret', env.SSO_CLIENT_SECRET.trim());
  }

  let tokenData = null;
  try {
    const tokenRes = await fetch(oidc.tokenEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json'
      },
      body: bodyParams.toString()
    });
    if (!tokenRes.ok) {
      return redirectResponse(appendQueryParam(returnTo, 'auth_error', 'token_exchange_failed'), 302, [clearTxCookie]);
    }
    tokenData = await tokenRes.json();
  } catch {
    return redirectResponse(appendQueryParam(returnTo, 'auth_error', 'token_exchange_failed'), 302, [clearTxCookie]);
  }

  let claims = null;
  if (tokenData?.access_token) {
    try {
      const userInfoRes = await fetch(oidc.userinfoEndpoint, {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: 'application/json'
        }
      });
      if (userInfoRes.ok) {
        claims = await userInfoRes.json();
      }
    } catch {
      // Fall back to id_token claims below
    }
  }

  if (!claims?.sub && tokenData?.id_token) {
    const idClaims = decodeJwtPayload(tokenData.id_token);
    if (idClaims && typeof idClaims === 'object') {
      claims = { ...(idClaims || {}), ...(claims || {}) };
    }
  }

  const sub = typeof claims?.sub === 'string' ? claims.sub.trim() : '';
  if (!sub) {
    return redirectResponse(appendQueryParam(returnTo, 'auth_error', 'missing_subject'), 302, [clearTxCookie]);
  }

  const email = typeof claims.email === 'string' && claims.email.trim() ? claims.email.trim() : null;
  const name =
    (typeof claims.name === 'string' && claims.name.trim()) ||
    (typeof claims.preferred_username === 'string' && claims.preferred_username.trim()) ||
    (email ? email.split('@')[0] : 'Learner');
  const picture = typeof claims.picture === 'string' && claims.picture.trim() ? claims.picture.trim() : null;

  // Auto-approve every authenticated VedGupta SSO user in Turso
  if (isDbConfigured(env)) {
    try {
      await ensureSchema(env);
      await tursoExecute(
        env,
        `INSERT INTO users (sub, email, name, picture, approved, created_at, updated_at, last_login_at)
         VALUES (?, ?, ?, ?, 1, datetime('now'), datetime('now'), datetime('now'))
         ON CONFLICT(sub) DO UPDATE SET
           email = COALESCE(excluded.email, users.email),
           name = COALESCE(excluded.name, users.name),
           picture = COALESCE(excluded.picture, users.picture),
           approved = 1,
           updated_at = datetime('now'),
           last_login_at = datetime('now')`,
        [sub, email, name, picture]
      );
    } catch {
      // Allow sign-in to proceed even if DB sync is temporarily unreachable
    }
  }

  const now = Math.floor(Date.now() / 1000);
  const sessionToken = await signToken(
    {
      sub,
      email,
      name,
      picture,
      iat: now,
      exp: now + SESSION_TTL_SECONDS
    },
    env.SESSION_SECRET
  );

  const sessionCookie = buildSetCookie(SESSION_COOKIE_NAME, sessionToken, {
    maxAge: SESSION_TTL_SECONDS,
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure
  });

  return redirectResponse(appendQueryParam(returnTo, 'auth', 'signed_in'), 302, [
    clearTxCookie,
    sessionCookie,
    buildHintCookie(true, secure)
  ]);
}

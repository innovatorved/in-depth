import { constantTimeEqual } from '../../lib/crypto.js';
import { redirectResponse } from '../../lib/http.js';
import { exchangeAuthorizationCode, resolveUserProfile } from '../../lib/oidc.js';
import { upsertApprovedUser } from '../../lib/repository.js';
import {
  appendQueryParam,
  clearOAuthTxCookie,
  createSessionCookies,
  isAuthConfigured,
  readOAuthTransaction,
  sanitizeReturnTo
} from '../../lib/session.js';
import { isDbConfigured } from '../../lib/turso.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const reqUrl = new URL(request.url);
  const clearTx = clearOAuthTxCookie(request);

  if (!isAuthConfigured(env)) {
    return redirectResponse(appendQueryParam('/', 'auth_error', 'not_configured'), 302, [clearTx]);
  }

  const tx = await readOAuthTransaction(request, env.SESSION_SECRET);
  const returnTo = sanitizeReturnTo(tx?.returnTo);

  const errorParam = reqUrl.searchParams.get('error');
  if (errorParam) {
    return redirectResponse(appendQueryParam(returnTo, 'auth_error', errorParam), 302, [clearTx]);
  }

  const code = reqUrl.searchParams.get('code');
  const state = reqUrl.searchParams.get('state');
  if (!tx || !code || !state || !constantTimeEqual(String(state), String(tx.state || ''))) {
    return redirectResponse(appendQueryParam(returnTo, 'auth_error', 'invalid_state'), 302, [clearTx]);
  }

  let tokenData = null;
  try {
    tokenData = await exchangeAuthorizationCode({
      env,
      origin: reqUrl.origin,
      code,
      codeVerifier: tx.codeVerifier
    });
  } catch {
    tokenData = null;
  }

  if (!tokenData) {
    return redirectResponse(appendQueryParam(returnTo, 'auth_error', 'token_exchange_failed'), 302, [clearTx]);
  }

  const user = await resolveUserProfile({ env, tokenData });
  if (!user) {
    return redirectResponse(appendQueryParam(returnTo, 'auth_error', 'missing_subject'), 302, [clearTx]);
  }

  if (isDbConfigured(env)) {
    try {
      await upsertApprovedUser(env, user);
    } catch {
      // Allow sign-in to proceed even if DB is temporarily unreachable
    }
  }

  const sessionCookies = await createSessionCookies(user, env.SESSION_SECRET, request);
  return redirectResponse(appendQueryParam(returnTo, 'auth', 'signed_in'), 302, [clearTx, ...sessionCookies]);
}

import { redirectResponse } from '../../lib/http.js';
import { buildAuthorizeUrl } from '../../lib/oidc.js';
import {
  appendQueryParam,
  createOAuthTransaction,
  isAuthConfigured,
  sanitizeReturnTo
} from '../../lib/session.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const reqUrl = new URL(request.url);
  const returnTo = sanitizeReturnTo(reqUrl.searchParams.get('returnTo'));

  if (!isAuthConfigured(env)) {
    return redirectResponse(appendQueryParam(returnTo, 'auth_error', 'not_configured'));
  }

  const tx = await createOAuthTransaction(returnTo, env.SESSION_SECRET, request);
  const authorizeUrl = buildAuthorizeUrl({
    env,
    origin: reqUrl.origin,
    state: tx.state,
    nonce: tx.nonce,
    codeChallenge: tx.codeChallenge
  });

  return redirectResponse(authorizeUrl, 302, [tx.cookie]);
}

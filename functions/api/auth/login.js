import {
  OAUTH_TX_COOKIE_NAME,
  OAUTH_TX_TTL_SECONDS,
  appendQueryParam,
  buildSetCookie,
  computeCodeChallenge,
  getOidcConfig,
  isAuthConfigured,
  isHttpsRequest,
  randomBase64Url,
  redirectResponse,
  sanitizeReturnTo,
  signToken
} from '../../lib/auth.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const reqUrl = new URL(request.url);
  const returnTo = sanitizeReturnTo(reqUrl.searchParams.get('returnTo'));

  if (!isAuthConfigured(env)) {
    return redirectResponse(appendQueryParam(returnTo, 'auth_error', 'not_configured'));
  }

  const oidc = getOidcConfig(env);
  const redirectUri = (env.SSO_REDIRECT_URI && env.SSO_REDIRECT_URI.trim()) || `${reqUrl.origin}/api/auth/callback`;

  const state = randomBase64Url(24);
  const nonce = randomBase64Url(24);
  const codeVerifier = randomBase64Url(32);
  const codeChallenge = await computeCodeChallenge(codeVerifier);
  const exp = Math.floor(Date.now() / 1000) + OAUTH_TX_TTL_SECONDS;

  const txToken = await signToken(
    { state, nonce, codeVerifier, returnTo, exp },
    env.SESSION_SECRET
  );

  const txCookie = buildSetCookie(OAUTH_TX_COOKIE_NAME, txToken, {
    maxAge: OAUTH_TX_TTL_SECONDS,
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: isHttpsRequest(request)
  });

  const authUrl = new URL(oidc.authorizationEndpoint);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', env.SSO_CLIENT_ID.trim());
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', 'openid profile email');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('nonce', nonce);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  return redirectResponse(authUrl.toString(), 302, [txCookie]);
}

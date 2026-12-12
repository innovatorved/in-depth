/**
 * VedGupta SSO (sso.vedgupta.in) OIDC + PKCE protocol client.
 */

import { decodeJwtPayload } from './crypto.js';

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

export function getRedirectUri(env, origin) {
  return (env?.SSO_REDIRECT_URI && env.SSO_REDIRECT_URI.trim()) || `${origin}/api/auth/callback`;
}

export function buildAuthorizeUrl({ env, origin, state, nonce, codeChallenge }) {
  const oidc = getOidcConfig(env);
  const authUrl = new URL(oidc.authorizationEndpoint);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', env.SSO_CLIENT_ID.trim());
  authUrl.searchParams.set('redirect_uri', getRedirectUri(env, origin));
  authUrl.searchParams.set('scope', 'openid profile email');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('nonce', nonce);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  return authUrl.toString();
}

export async function exchangeAuthorizationCode({ env, origin, code, codeVerifier }) {
  const oidc = getOidcConfig(env);
  const bodyParams = new URLSearchParams();
  bodyParams.set('grant_type', 'authorization_code');
  bodyParams.set('code', code);
  bodyParams.set('redirect_uri', getRedirectUri(env, origin));
  bodyParams.set('client_id', env.SSO_CLIENT_ID.trim());
  bodyParams.set('code_verifier', codeVerifier);
  if (typeof env.SSO_CLIENT_SECRET === 'string' && env.SSO_CLIENT_SECRET.trim()) {
    bodyParams.set('client_secret', env.SSO_CLIENT_SECRET.trim());
  }

  const res = await fetch(oidc.tokenEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json'
    },
    body: bodyParams.toString()
  });

  if (!res.ok) return null;
  return res.json();
}

export async function resolveUserProfile({ env, tokenData }) {
  const oidc = getOidcConfig(env);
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
      claims = { ...idClaims, ...(claims || {}) };
    }
  }

  const sub = typeof claims?.sub === 'string' ? claims.sub.trim() : '';
  if (!sub) return null;

  const email = typeof claims.email === 'string' && claims.email.trim() ? claims.email.trim() : null;
  const name =
    (typeof claims.name === 'string' && claims.name.trim()) ||
    (typeof claims.preferred_username === 'string' && claims.preferred_username.trim()) ||
    (email ? email.split('@')[0] : 'Learner');
  const picture = typeof claims.picture === 'string' && claims.picture.trim() ? claims.picture.trim() : null;

  return { sub, email, name, picture };
}

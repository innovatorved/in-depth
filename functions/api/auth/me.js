import { isHttpsRequest, jsonResponse } from '../../lib/http.js';
import {
  HINT_COOKIE_NAME,
  buildHintCookie,
  getSession,
  isAuthConfigured,
  parseCookies
} from '../../lib/session.js';
import { isDbConfigured } from '../../lib/turso.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const session = await getSession(request, env);

  const extraHeaders = [];
  if (!session && parseCookies(request)[HINT_COOKIE_NAME]) {
    extraHeaders.push(['Set-Cookie', buildHintCookie(false, isHttpsRequest(request))]);
  }

  return jsonResponse(
    {
      authenticated: Boolean(session),
      configured: isAuthConfigured(env),
      dbConfigured: isDbConfigured(env),
      user: session
        ? { sub: session.sub, email: session.email, name: session.name, picture: session.picture }
        : null
    },
    200,
    extraHeaders
  );
}

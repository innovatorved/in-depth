import { jsonResponse, redirectResponse } from '../../lib/http.js';
import { clearSessionCookies, sanitizeReturnTo } from '../../lib/session.js';

export async function onRequestPost(context) {
  const cookies = clearSessionCookies(context.request);
  return jsonResponse(
    { ok: true },
    200,
    cookies.map((c) => ['Set-Cookie', c])
  );
}

export async function onRequestGet(context) {
  const reqUrl = new URL(context.request.url);
  const returnTo = sanitizeReturnTo(reqUrl.searchParams.get('returnTo'));
  return redirectResponse(returnTo, 302, clearSessionCookies(context.request));
}

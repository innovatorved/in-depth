import {
  SESSION_COOKIE_NAME,
  buildSetCookie,
  isHttpsRequest,
  jsonResponse,
  redirectResponse,
  sanitizeReturnTo
} from '../../lib/auth.js';

function clearSessionCookie(request) {
  return buildSetCookie(SESSION_COOKIE_NAME, '', {
    maxAge: 0,
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: isHttpsRequest(request)
  });
}

export async function onRequestPost(context) {
  return jsonResponse(
    { ok: true },
    200,
    { 'Set-Cookie': clearSessionCookie(context.request) }
  );
}

export async function onRequestGet(context) {
  const reqUrl = new URL(context.request.url);
  const returnTo = sanitizeReturnTo(reqUrl.searchParams.get('returnTo'));
  return redirectResponse(returnTo, 302, [clearSessionCookie(context.request)]);
}

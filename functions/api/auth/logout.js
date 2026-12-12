import {
  SESSION_COOKIE_NAME,
  buildHintCookie,
  buildSetCookie,
  isHttpsRequest,
  jsonResponse,
  redirectResponse,
  sanitizeReturnTo
} from '../../lib/auth.js';

function clearAuthCookies(request) {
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

export async function onRequestPost(context) {
  const cookies = clearAuthCookies(context.request);
  return jsonResponse(
    { ok: true },
    200,
    cookies.map((c) => ['Set-Cookie', c])
  );
}

export async function onRequestGet(context) {
  const reqUrl = new URL(context.request.url);
  const returnTo = sanitizeReturnTo(reqUrl.searchParams.get('returnTo'));
  return redirectResponse(returnTo, 302, clearAuthCookies(context.request));
}

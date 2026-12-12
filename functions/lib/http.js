/**
 * HTTP request parsing, origin checks, and standard JSON/redirect response builders.
 */

const textEncoder = new TextEncoder();

export function isHttpsRequest(request) {
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSameOrigin(request) {
  const originHeader = request?.headers?.get?.('Origin');
  if (!originHeader) return true;
  try {
    return originHeader === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function readJsonBody(request, maxBytes) {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, status: 413, error: 'payload_too_large' };
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, status: 400, error: 'invalid_body' };
  }

  if (textEncoder.encode(rawText).byteLength > maxBytes) {
    return { ok: false, status: 413, error: 'payload_too_large' };
  }

  try {
    const data = JSON.parse(rawText);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, status: 400, error: 'invalid_json' };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, status: 400, error: 'invalid_json' };
  }
}

export function jsonResponse(body, status = 200, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store, private');
  return new Response(JSON.stringify(body), { status, headers });
}

export function redirectResponse(location, status = 302, setCookies = []) {
  const headers = new Headers();
  headers.set('Location', location);
  headers.set('Cache-Control', 'no-store, private');
  for (const cookie of setCookies) {
    headers.append('Set-Cookie', cookie);
  }
  return new Response(null, { status, headers });
}

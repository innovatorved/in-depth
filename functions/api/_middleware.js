/**
 * Shared API middleware for /api/*:
 * - Same-origin Origin header guard on mutating requests
 * - Uniform JSON error boundary
 * - Security & no-store cache headers on every API response
 */

import { isSameOrigin, jsonResponse } from '../lib/http.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function withApiSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  if (!headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store, private');
  }
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export async function onRequest(context) {
  const { request } = context;

  if (MUTATING_METHODS.has(request.method) && !isSameOrigin(request)) {
    return withApiSecurityHeaders(jsonResponse({ error: 'forbidden_origin' }, 403));
  }

  try {
    const response = await context.next();
    return withApiSecurityHeaders(response);
  } catch {
    return withApiSecurityHeaders(jsonResponse({ error: 'internal_error' }, 500));
  }
}

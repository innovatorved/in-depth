import { jsonResponse, readJsonBody } from '../lib/http.js';
import { MAX_PAYLOAD_BYTES } from '../lib/progress.js';
import {
  loadUserProgress,
  mergeUserProgress,
  replaceUserProgress
} from '../lib/repository.js';
import { getSession } from '../lib/session.js';
import { isDbConfigured } from '../lib/turso.js';

async function requireAuthenticatedDb(context) {
  const { request, env } = context;
  const session = await getSession(request, env);
  if (!session) {
    return { error: jsonResponse({ error: 'unauthorized' }, 401) };
  }
  if (!isDbConfigured(env)) {
    return { error: jsonResponse({ error: 'database_not_configured' }, 503) };
  }
  return { session, env };
}

export async function onRequestGet(context) {
  const auth = await requireAuthenticatedDb(context);
  if (auth.error) return auth.error;

  const cloud = await loadUserProgress(auth.env, auth.session);
  return jsonResponse({
    schema: 'indepth-sync-v1',
    courses: cloud.courses,
    lastActive: cloud.lastActive,
    extras: cloud.extras,
    updatedAt: cloud.updatedAt
  });
}

async function handleWrite(context) {
  const auth = await requireAuthenticatedDb(context);
  if (auth.error) return auth.error;

  const parsed = await readJsonBody(context.request, MAX_PAYLOAD_BYTES);
  if (!parsed.ok) {
    return jsonResponse({ error: parsed.error }, parsed.status);
  }

  const mode = parsed.data.mode === 'replace' ? 'replace' : 'merge';
  const result =
    mode === 'replace'
      ? await replaceUserProgress(auth.env, auth.session, parsed.data)
      : await mergeUserProgress(auth.env, auth.session, parsed.data);

  if (result.error) {
    return jsonResponse({ error: result.error }, result.status || 400);
  }
  return jsonResponse(result);
}

export async function onRequestPost(context) {
  return handleWrite(context);
}

export async function onRequestPut(context) {
  return handleWrite(context);
}

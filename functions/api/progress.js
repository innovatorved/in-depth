import { getSession, jsonResponse } from '../lib/auth.js';
import {
  ALLOWED_COURSES,
  MAX_EXTRAS_BYTES,
  MAX_PAYLOAD_BYTES,
  mergeProgressStates,
  sanitizeExtras,
  sanitizeLastActive,
  sanitizeProgressState
} from '../lib/progress.js';
import { ensureSchema, isDbConfigured, tursoBatch, tursoExecute } from '../lib/turso.js';

function safeParseJson(text, fallback = null) {
  if (typeof text !== 'string' || !text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function isSchemaOrFkError(err) {
  const msg = String(err?.message || '');
  return /no such table|FOREIGN KEY constraint failed/i.test(msg);
}

async function ensureUserRow(env, session) {
  await tursoExecute(
    env,
    `INSERT INTO users (sub, email, name, picture, approved, created_at, updated_at, last_login_at)
     VALUES (?, ?, ?, ?, 1, datetime('now'), datetime('now'), datetime('now'))
     ON CONFLICT(sub) DO NOTHING`,
    [session.sub, session.email, session.name, session.picture]
  );
}

async function loadCloudProgress(env, userSub) {
  const [progRes, metaRes] = await tursoBatch(env, [
    {
      sql: 'SELECT course_id, data_json, updated_at FROM user_progress WHERE user_sub = ?',
      args: [userSub]
    },
    {
      sql: 'SELECT last_active_json, extras_json, updated_at FROM user_meta WHERE user_sub = ?',
      args: [userSub]
    }
  ]);

  const courses = {};
  let latestUpdatedAt = null;

  for (const row of progRes.rows) {
    if (!ALLOWED_COURSES.includes(row.course_id)) continue;
    const parsed = safeParseJson(row.data_json, null);
    if (parsed) {
      courses[row.course_id] = sanitizeProgressState(parsed);
    }
    if (row.updated_at && (!latestUpdatedAt || row.updated_at > latestUpdatedAt)) {
      latestUpdatedAt = row.updated_at;
    }
  }

  const metaRow = metaRes.rows[0] || null;
  const lastActive = metaRow ? sanitizeLastActive(safeParseJson(metaRow.last_active_json, null)) : null;
  const extras = metaRow ? sanitizeExtras(safeParseJson(metaRow.extras_json, {})) : {};
  if (metaRow?.updated_at && (!latestUpdatedAt || metaRow.updated_at > latestUpdatedAt)) {
    latestUpdatedAt = metaRow.updated_at;
  }

  return {
    courses,
    lastActive,
    extras,
    updatedAt: latestUpdatedAt
  };
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse({ error: 'unauthorized' }, 401);
  }
  if (!isDbConfigured(env)) {
    return jsonResponse({ error: 'database_not_configured' }, 503);
  }

  let cloud;
  try {
    cloud = await loadCloudProgress(env, session.sub);
  } catch (err) {
    if (!isSchemaOrFkError(err)) throw err;
    await ensureSchema(env);
    await ensureUserRow(env, session);
    cloud = await loadCloudProgress(env, session.sub);
  }

  return jsonResponse({
    schema: 'indepth-sync-v1',
    courses: cloud.courses,
    lastActive: cloud.lastActive,
    extras: cloud.extras,
    updatedAt: cloud.updatedAt
  });
}

async function executeWriteWithRecovery(env, session, statements) {
  if (!statements.length) return;
  try {
    await tursoBatch(env, statements);
  } catch (err) {
    if (!isSchemaOrFkError(err)) throw err;
    await ensureSchema(env);
    await ensureUserRow(env, session);
    await tursoBatch(env, statements);
  }
}

async function handleWrite(context) {
  const { request, env } = context;
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse({ error: 'unauthorized' }, 401);
  }
  if (!isDbConfigured(env)) {
    return jsonResponse({ error: 'database_not_configured' }, 503);
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_PAYLOAD_BYTES) {
    return jsonResponse({ error: 'payload_too_large' }, 413);
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse({ error: 'invalid_body' }, 400);
  }

  const byteLen = new TextEncoder().encode(rawText).byteLength;
  if (byteLen > MAX_PAYLOAD_BYTES) {
    return jsonResponse({ error: 'payload_too_large' }, 413);
  }

  const body = safeParseJson(rawText, null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonResponse({ error: 'invalid_json' }, 400);
  }

  const mode = body.mode === 'replace' ? 'replace' : 'merge';
  const nowIso = new Date().toISOString();
  const statements = [];

  if (mode === 'replace') {
    const writtenCourses = {};
    if (body.courses && typeof body.courses === 'object' && !Array.isArray(body.courses)) {
      for (const courseId of ALLOWED_COURSES) {
        if (!(courseId in body.courses)) continue;
        const clean = sanitizeProgressState(body.courses[courseId]);
        writtenCourses[courseId] = clean;
        statements.push({
          sql: `INSERT INTO user_progress (user_sub, course_id, data_json, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(user_sub, course_id) DO UPDATE SET
                  data_json = excluded.data_json,
                  updated_at = excluded.updated_at`,
          args: [session.sub, courseId, JSON.stringify(clean), nowIso]
        });
      }
    }

    const hasLastActive = 'lastActive' in body && body.lastActive !== undefined;
    const hasExtras = 'extras' in body && body.extras !== undefined;
    const nextLastActive = hasLastActive ? sanitizeLastActive(body.lastActive) : undefined;
    const nextExtras = hasExtras ? sanitizeExtras(body.extras) : undefined;

    if (hasExtras) {
      const extrasBytes = new TextEncoder().encode(JSON.stringify(nextExtras)).byteLength;
      if (extrasBytes > MAX_EXTRAS_BYTES) {
        return jsonResponse({ error: 'extras_too_large' }, 413);
      }
    }

    if (hasLastActive && hasExtras) {
      statements.push({
        sql: `INSERT INTO user_meta (user_sub, last_active_json, extras_json, updated_at)
              VALUES (?, ?, ?, ?)
              ON CONFLICT(user_sub) DO UPDATE SET
                last_active_json = excluded.last_active_json,
                extras_json = excluded.extras_json,
                updated_at = excluded.updated_at`,
        args: [
          session.sub,
          nextLastActive ? JSON.stringify(nextLastActive) : null,
          JSON.stringify(nextExtras),
          nowIso
        ]
      });
    } else if (hasLastActive) {
      statements.push({
        sql: `INSERT INTO user_meta (user_sub, last_active_json, extras_json, updated_at)
              VALUES (?, ?, '{}', ?)
              ON CONFLICT(user_sub) DO UPDATE SET
                last_active_json = excluded.last_active_json,
                updated_at = excluded.updated_at`,
        args: [session.sub, nextLastActive ? JSON.stringify(nextLastActive) : null, nowIso]
      });
    } else if (hasExtras) {
      statements.push({
        sql: `INSERT INTO user_meta (user_sub, last_active_json, extras_json, updated_at)
              VALUES (?, NULL, ?, ?)
              ON CONFLICT(user_sub) DO UPDATE SET
                extras_json = excluded.extras_json,
                updated_at = excluded.updated_at`,
        args: [session.sub, JSON.stringify(nextExtras), nowIso]
      });
    }

    await executeWriteWithRecovery(env, session, statements);

    return jsonResponse({
      ok: true,
      schema: 'indepth-sync-v1',
      courses: writtenCourses,
      lastActive: nextLastActive,
      extras: nextExtras,
      updatedAt: nowIso
    });
  }

  // Merge mode (initial sign-in merge or explicit import)
  let existing;
  try {
    existing = await loadCloudProgress(env, session.sub);
  } catch (err) {
    if (!isSchemaOrFkError(err)) throw err;
    await ensureSchema(env);
    await ensureUserRow(env, session);
    existing = await loadCloudProgress(env, session.sub);
  }

  const nextCourses = { ...existing.courses };
  if (body.courses && typeof body.courses === 'object' && !Array.isArray(body.courses)) {
    for (const courseId of ALLOWED_COURSES) {
      if (!(courseId in body.courses)) continue;
      const incoming = sanitizeProgressState(body.courses[courseId]);
      const finalState = existing.courses[courseId]
        ? mergeProgressStates(existing.courses[courseId], incoming)
        : incoming;
      nextCourses[courseId] = finalState;
      statements.push({
        sql: `INSERT INTO user_progress (user_sub, course_id, data_json, updated_at)
              VALUES (?, ?, ?, ?)
              ON CONFLICT(user_sub, course_id) DO UPDATE SET
                data_json = excluded.data_json,
                updated_at = excluded.updated_at`,
        args: [session.sub, courseId, JSON.stringify(finalState), nowIso]
      });
    }
  }

  let nextLastActive = existing.lastActive;
  let metaDirty = false;
  if ('lastActive' in body && body.lastActive !== undefined) {
    const incomingLastActive = sanitizeLastActive(body.lastActive);
    if (incomingLastActive && (!existing.lastActive || incomingLastActive.ts >= (existing.lastActive.ts || 0))) {
      nextLastActive = incomingLastActive;
    }
    metaDirty = true;
  }

  let nextExtras = { ...existing.extras };
  if ('extras' in body && body.extras !== undefined) {
    const incomingExtras = sanitizeExtras(body.extras);
    nextExtras = sanitizeExtras({ ...existing.extras, ...incomingExtras });
    const extrasBytes = new TextEncoder().encode(JSON.stringify(nextExtras)).byteLength;
    if (extrasBytes > MAX_EXTRAS_BYTES) {
      return jsonResponse({ error: 'extras_too_large' }, 413);
    }
    metaDirty = true;
  }

  if (metaDirty) {
    statements.push({
      sql: `INSERT INTO user_meta (user_sub, last_active_json, extras_json, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_sub) DO UPDATE SET
              last_active_json = excluded.last_active_json,
              extras_json = excluded.extras_json,
              updated_at = excluded.updated_at`,
      args: [
        session.sub,
        nextLastActive ? JSON.stringify(nextLastActive) : null,
        JSON.stringify(nextExtras),
        nowIso
      ]
    });
  }

  await executeWriteWithRecovery(env, session, statements);

  return jsonResponse({
    ok: true,
    schema: 'indepth-sync-v1',
    courses: nextCourses,
    lastActive: nextLastActive,
    extras: nextExtras,
    updatedAt: statements.length > 0 ? nowIso : existing.updatedAt
  });
}

export async function onRequestPost(context) {
  return handleWrite(context);
}

export async function onRequestPut(context) {
  return handleWrite(context);
}

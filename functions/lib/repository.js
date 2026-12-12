/**
 * Turso data-access layer for users, course progress, and learner metadata.
 * Uses lazy schema/user recovery so hot reads and replace writes execute in 1 pipeline call.
 */

import {
  ALLOWED_COURSES,
  MAX_EXTRAS_BYTES,
  mergeProgressStates,
  sanitizeExtras,
  sanitizeLastActive,
  sanitizeProgressState
} from './progress.js';
import { ensureSchema, isSchemaOrFkError, tursoBatch, tursoExecute } from './turso.js';

function safeParseJson(text, fallback = null) {
  if (typeof text !== 'string' || !text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export async function upsertApprovedUser(env, user) {
  await ensureSchema(env);
  await tursoExecute(
    env,
    `INSERT INTO users (sub, email, name, picture, approved, created_at, updated_at, last_login_at)
     VALUES (?, ?, ?, ?, 1, datetime('now'), datetime('now'), datetime('now'))
     ON CONFLICT(sub) DO UPDATE SET
       email = COALESCE(excluded.email, users.email),
       name = COALESCE(excluded.name, users.name),
       picture = COALESCE(excluded.picture, users.picture),
       approved = 1,
       updated_at = datetime('now'),
       last_login_at = datetime('now')`,
    [user.sub, user.email, user.name, user.picture]
  );
}

async function ensureUserRow(env, user) {
  await tursoExecute(
    env,
    `INSERT INTO users (sub, email, name, picture, approved, created_at, updated_at, last_login_at)
     VALUES (?, ?, ?, ?, 1, datetime('now'), datetime('now'), datetime('now'))
     ON CONFLICT(sub) DO NOTHING`,
    [user.sub, user.email, user.name, user.picture]
  );
}

async function withRecovery(env, user, operation) {
  try {
    return await operation();
  } catch (err) {
    if (!isSchemaOrFkError(err)) throw err;
    await ensureSchema(env);
    await ensureUserRow(env, user);
    return operation();
  }
}

export async function loadUserProgress(env, user) {
  return withRecovery(env, user, async () => {
    const [progRes, metaRes] = await tursoBatch(env, [
      {
        sql: 'SELECT course_id, data_json, updated_at FROM user_progress WHERE user_sub = ?',
        args: [user.sub]
      },
      {
        sql: 'SELECT last_active_json, extras_json, updated_at FROM user_meta WHERE user_sub = ?',
        args: [user.sub]
      }
    ]);

    const courses = {};
    let updatedAt = null;

    for (const row of progRes.rows) {
      if (!ALLOWED_COURSES.includes(row.course_id)) continue;
      const parsed = safeParseJson(row.data_json, null);
      if (parsed) courses[row.course_id] = sanitizeProgressState(parsed);
      if (row.updated_at && (!updatedAt || row.updated_at > updatedAt)) {
        updatedAt = row.updated_at;
      }
    }

    const metaRow = metaRes.rows[0] || null;
    const lastActive = metaRow ? sanitizeLastActive(safeParseJson(metaRow.last_active_json, null)) : null;
    const extras = metaRow ? sanitizeExtras(safeParseJson(metaRow.extras_json, {})) : {};
    if (metaRow?.updated_at && (!updatedAt || metaRow.updated_at > updatedAt)) {
      updatedAt = metaRow.updated_at;
    }

    return { courses, lastActive, extras, updatedAt };
  });
}

function buildCourseUpsert(sub, courseId, state, nowIso) {
  return {
    sql: `INSERT INTO user_progress (user_sub, course_id, data_json, updated_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(user_sub, course_id) DO UPDATE SET
            data_json = excluded.data_json,
            updated_at = excluded.updated_at`,
    args: [sub, courseId, JSON.stringify(state), nowIso]
  };
}

function buildMetaUpsert(sub, hasLastActive, lastActive, hasExtras, extras, nowIso) {
  if (hasLastActive && hasExtras) {
    return {
      sql: `INSERT INTO user_meta (user_sub, last_active_json, extras_json, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_sub) DO UPDATE SET
              last_active_json = excluded.last_active_json,
              extras_json = excluded.extras_json,
              updated_at = excluded.updated_at`,
      args: [sub, lastActive ? JSON.stringify(lastActive) : null, JSON.stringify(extras), nowIso]
    };
  }
  if (hasLastActive) {
    return {
      sql: `INSERT INTO user_meta (user_sub, last_active_json, extras_json, updated_at)
            VALUES (?, ?, '{}', ?)
            ON CONFLICT(user_sub) DO UPDATE SET
              last_active_json = excluded.last_active_json,
              updated_at = excluded.updated_at`,
      args: [sub, lastActive ? JSON.stringify(lastActive) : null, nowIso]
    };
  }
  if (hasExtras) {
    return {
      sql: `INSERT INTO user_meta (user_sub, last_active_json, extras_json, updated_at)
            VALUES (?, NULL, ?, ?)
            ON CONFLICT(user_sub) DO UPDATE SET
              extras_json = excluded.extras_json,
              updated_at = excluded.updated_at`,
      args: [sub, JSON.stringify(extras), nowIso]
    };
  }
  return null;
}

export async function replaceUserProgress(env, user, body) {
  const nowIso = new Date().toISOString();
  const statements = [];
  const writtenCourses = {};

  if (body.courses && typeof body.courses === 'object' && !Array.isArray(body.courses)) {
    for (const courseId of ALLOWED_COURSES) {
      if (!(courseId in body.courses)) continue;
      const clean = sanitizeProgressState(body.courses[courseId]);
      writtenCourses[courseId] = clean;
      statements.push(buildCourseUpsert(user.sub, courseId, clean, nowIso));
    }
  }

  const hasLastActive = 'lastActive' in body && body.lastActive !== undefined;
  const hasExtras = 'extras' in body && body.extras !== undefined;
  const nextLastActive = hasLastActive ? sanitizeLastActive(body.lastActive) : undefined;
  const nextExtras = hasExtras ? sanitizeExtras(body.extras) : undefined;

  if (hasExtras && new TextEncoder().encode(JSON.stringify(nextExtras)).byteLength > MAX_EXTRAS_BYTES) {
    return { error: 'extras_too_large', status: 413 };
  }

  const metaStmt = buildMetaUpsert(user.sub, hasLastActive, nextLastActive, hasExtras, nextExtras, nowIso);
  if (metaStmt) statements.push(metaStmt);

  if (statements.length > 0) {
    await withRecovery(env, user, () => tursoBatch(env, statements));
  }

  return {
    ok: true,
    schema: 'indepth-sync-v1',
    courses: writtenCourses,
    lastActive: nextLastActive,
    extras: nextExtras,
    updatedAt: nowIso
  };
}

export async function mergeUserProgress(env, user, body) {
  const existing = await loadUserProgress(env, user);
  const nowIso = new Date().toISOString();
  const statements = [];
  const nextCourses = { ...existing.courses };

  if (body.courses && typeof body.courses === 'object' && !Array.isArray(body.courses)) {
    for (const courseId of ALLOWED_COURSES) {
      if (!(courseId in body.courses)) continue;
      const incoming = sanitizeProgressState(body.courses[courseId]);
      const finalState = existing.courses[courseId]
        ? mergeProgressStates(existing.courses[courseId], incoming)
        : incoming;
      nextCourses[courseId] = finalState;
      statements.push(buildCourseUpsert(user.sub, courseId, finalState, nowIso));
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
    nextExtras = sanitizeExtras({ ...existing.extras, ...sanitizeExtras(body.extras) });
    if (new TextEncoder().encode(JSON.stringify(nextExtras)).byteLength > MAX_EXTRAS_BYTES) {
      return { error: 'extras_too_large', status: 413 };
    }
    metaDirty = true;
  }

  if (metaDirty) {
    statements.push(buildMetaUpsert(user.sub, true, nextLastActive, true, nextExtras, nowIso));
  }

  if (statements.length > 0) {
    await withRecovery(env, user, () => tursoBatch(env, statements));
  }

  return {
    ok: true,
    schema: 'indepth-sync-v1',
    courses: nextCourses,
    lastActive: nextLastActive,
    extras: nextExtras,
    updatedAt: statements.length > 0 ? nowIso : existing.updatedAt
  };
}

/**
 * Zero-dependency Turso (libSQL) HTTP v2 Pipeline client for Cloudflare Pages Functions.
 * Auto-provisions schema on first use per isolate.
 */

const schemaInitializedUrls = new Set();

export function isDbConfigured(env) {
  return Boolean(
    env &&
      typeof env.TURSO_DATABASE_URL === 'string' &&
      env.TURSO_DATABASE_URL.trim() &&
      typeof env.TURSO_AUTH_TOKEN === 'string' &&
      env.TURSO_AUTH_TOKEN.trim()
  );
}

export function getTursoPipelineUrl(databaseUrl) {
  const trimmed = String(databaseUrl || '').trim().replace(/\/+$/, '');
  const httpUrl = trimmed
    .replace(/^libsql:\/\//i, 'https://')
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://');
  return `${httpUrl}/v2/pipeline`;
}

export function encodeArg(value) {
  if (value === null || value === undefined) {
    return { type: 'null' };
  }
  if (typeof value === 'boolean') {
    return { type: 'integer', value: value ? '1' : '0' };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return { type: 'null' };
    }
    if (Number.isInteger(value)) {
      return { type: 'integer', value: String(value) };
    }
    return { type: 'float', value };
  }
  return { type: 'text', value: String(value) };
}

function decodeCell(cell) {
  if (!cell || cell.type === 'null') return null;
  if (cell.type === 'integer') return Number(cell.value);
  if (cell.type === 'float') return Number(cell.value);
  return cell.value ?? null;
}

function parseExecuteResult(resultObj) {
  const cols = (resultObj?.cols || []).map((c) => c.name);
  const rawRows = resultObj?.rows || [];
  const rows = rawRows.map((row) => {
    const obj = {};
    for (let i = 0; i < cols.length; i++) {
      obj[cols[i]] = decodeCell(row[i]);
    }
    return obj;
  });
  return {
    columns: cols,
    rows,
    affectedRowCount: resultObj?.affected_row_count ?? 0,
    lastInsertRowid: resultObj?.last_insert_rowid ?? null
  };
}

export async function tursoBatch(env, statements) {
  if (!isDbConfigured(env)) {
    throw new Error('Turso database is not configured');
  }
  const url = getTursoPipelineUrl(env.TURSO_DATABASE_URL);
  const requests = statements.map((stmt) => ({
    type: 'execute',
    stmt: {
      sql: stmt.sql,
      args: Array.isArray(stmt.args) ? stmt.args.map(encodeArg) : []
    }
  }));
  requests.push({ type: 'close' });

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.TURSO_AUTH_TOKEN.trim()}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ requests })
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Turso HTTP ${res.status}: ${text.slice(0, 300)}`);
  }

  const data = await res.json();
  const results = Array.isArray(data?.results) ? data.results : [];
  const parsed = [];

  for (let i = 0; i < statements.length; i++) {
    const entry = results[i];
    if (!entry) {
      throw new Error(`Turso missing result for statement ${i}`);
    }
    if (entry.type === 'error') {
      throw new Error(`Turso SQL error: ${entry.error?.message || JSON.stringify(entry.error)}`);
    }
    parsed.push(parseExecuteResult(entry.response?.result || {}));
  }

  return parsed;
}

export async function tursoExecute(env, sql, args = []) {
  const [res] = await tursoBatch(env, [{ sql, args }]);
  return res;
}

export const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    sub TEXT PRIMARY KEY,
    email TEXT,
    name TEXT,
    picture TEXT,
    approved INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_login_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS user_progress (
    user_sub TEXT NOT NULL,
    course_id TEXT NOT NULL,
    data_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_sub, course_id),
    FOREIGN KEY (user_sub) REFERENCES users(sub) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS user_meta (
    user_sub TEXT PRIMARY KEY,
    last_active_json TEXT,
    extras_json TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_sub) REFERENCES users(sub) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_user_progress_updated ON user_progress(user_sub, updated_at)`
];

export function isSchemaOrFkError(err) {
  return /no such table|FOREIGN KEY constraint failed/i.test(String(err?.message || ''));
}

export async function ensureSchema(env) {
  if (!isDbConfigured(env)) return false;
  const key = env.TURSO_DATABASE_URL.trim();
  if (schemaInitializedUrls.has(key)) {
    return true;
  }
  await tursoBatch(
    env,
    SCHEMA_STATEMENTS.map((sql) => ({ sql, args: [] }))
  );
  schemaInitializedUrls.add(key);
  return true;
}

#!/usr/bin/env node
/**
 * Idempotent Turso (libSQL) schema migration runner.
 * Reads TURSO_DATABASE_URL and TURSO_AUTH_TOKEN from process.env, .dev.vars, or .env.
 *
 * Usage:
 *   node tools/migrate-turso.js
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) out[key] = val;
  }
  return out;
}

function getPipelineUrl(databaseUrl) {
  const trimmed = String(databaseUrl || '').trim().replace(/\/+$/, '');
  const httpUrl = trimmed
    .replace(/^libsql:\/\//i, 'https://')
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://');
  return `${httpUrl}/v2/pipeline`;
}

function parseSqlStatements(sqlText) {
  const withoutComments = sqlText
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  return withoutComments
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function main() {
  const fileEnv = {
    ...loadEnvFile(path.join(ROOT, '.env')),
    ...loadEnvFile(path.join(ROOT, '.env.local')),
    ...loadEnvFile(path.join(ROOT, '.dev.vars'))
  };

  const databaseUrl = process.env.TURSO_DATABASE_URL || fileEnv.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN || fileEnv.TURSO_AUTH_TOKEN;

  if (!databaseUrl || !authToken) {
    console.error('✖ Missing TURSO_DATABASE_URL or TURSO_AUTH_TOKEN in environment, .dev.vars, or .env');
    process.exit(1);
  }

  const schemaPath = path.join(__dirname, 'turso-schema.sql');
  const sqlText = fs.readFileSync(schemaPath, 'utf8');
  const statements = parseSqlStatements(sqlText);
  if (!statements.length) {
    console.error('✖ No SQL statements found in tools/turso-schema.sql');
    process.exit(1);
  }

  const pipelineUrl = getPipelineUrl(databaseUrl);
  const requests = statements.map((sql) => ({
    type: 'execute',
    stmt: { sql, args: [] }
  }));
  requests.push({ type: 'close' });

  console.log(`Applying ${statements.length} schema statement(s) to ${pipelineUrl}...`);
  const res = await fetch(pipelineUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken.trim()}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ requests })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error(`✖ Turso migration failed (HTTP ${res.status}): ${errText}`);
    process.exit(1);
  }

  const data = await res.json();
  const results = Array.isArray(data?.results) ? data.results : [];
  for (let i = 0; i < statements.length; i++) {
    const entry = results[i];
    if (!entry || entry.type === 'error') {
      console.error(`✖ Statement ${i + 1} failed:`, entry?.error || 'unknown error');
      process.exit(1);
    }
  }

  console.log(`✓ Turso schema migration succeeded (${statements.length} statements applied).`);
}

main().catch((err) => {
  console.error('✖ Migration error:', err);
  process.exit(1);
});

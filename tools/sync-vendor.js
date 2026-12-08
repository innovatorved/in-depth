#!/usr/bin/env node
/**
 * Deterministically populates `shared/vendor/` and root `preview-sw.js`
 * from installed `node_modules/` packages and builds `shared/vendor/cm6-sql.js`.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const NM = path.join(ROOT, 'node_modules');
const VENDOR = path.join(ROOT, 'shared', 'vendor');

const PGLITE_EXTENSIONS = [
  'pg_trgm',
  'btree_gist',
  'ltree',
  'pageinspect',
  'pg_buffercache',
  'pg_freespacemap',
  'pg_visibility',
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyFile(src, dest) {
  if (!fs.existsSync(src)) {
    throw new Error(`Missing source file: ${path.relative(ROOT, src)}`);
  }
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function copyDirFiltered(srcDir, destDir, predicate) {
  if (!fs.existsSync(srcDir)) {
    throw new Error(`Missing source directory: ${path.relative(ROOT, srcDir)}`);
  }
  ensureDir(destDir);
  let count = 0;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (predicate && !predicate(entry.name)) continue;
    fs.copyFileSync(path.join(srcDir, entry.name), path.join(destDir, entry.name));
    count++;
  }
  return count;
}

async function main() {
  // Clean shared/vendor so stale hashed chunks (e.g. pglite chunk-*.js) never linger
  fs.rmSync(VENDOR, { recursive: true, force: true });
  ensureDir(VENDOR);

  // 1. @innovatorved/code-lab
  const codeLabDist = path.join(NM, '@innovatorved', 'code-lab', 'dist');
  copyFile(path.join(codeLabDist, 'code-lab.js'), path.join(VENDOR, 'code-lab.js'));
  copyFile(path.join(codeLabDist, 'code-lab.css'), path.join(VENDOR, 'code-lab.css'));
  copyFile(path.join(codeLabDist, 'extensions', 'guided-lab.js'), path.join(VENDOR, 'guided-lab.js'));
  copyFile(path.join(codeLabDist, 'extensions', 'linux.js'), path.join(VENDOR, 'code-lab-linux.js'));
  copyFile(path.join(codeLabDist, 'preview-sw.js'), path.join(ROOT, 'preview-sw.js'));
  console.log('[sync-vendor] Copied @innovatorved/code-lab bundles + root preview-sw.js');

  // 2. KaTeX
  const katexDist = path.join(NM, 'katex', 'dist');
  const katexOut = path.join(VENDOR, 'katex');
  copyFile(path.join(katexDist, 'katex.min.js'), path.join(katexOut, 'katex.min.js'));
  copyFile(path.join(katexDist, 'katex.min.css'), path.join(katexOut, 'katex.min.css'));
  copyFile(path.join(katexDist, 'contrib', 'auto-render.min.js'), path.join(katexOut, 'auto-render.min.js'));
  const fontCount = copyDirFiltered(path.join(katexDist, 'fonts'), path.join(katexOut, 'fonts'));
  console.log(`[sync-vendor] Copied KaTeX + ${fontCount} font files`);

  // 3. @electric-sql/pglite
  const pgDist = path.join(NM, '@electric-sql', 'pglite', 'dist');
  const pgOut = path.join(VENDOR, 'pglite');
  const pgCoreFiles = [
    'index.js',
    'pglite.js',
    'pglite.wasm',
    'pglite.data',
    'initdb.js',
    'initdb.wasm',
    'templating.js',
  ];
  for (const file of pgCoreFiles) {
    if (fs.existsSync(path.join(pgDist, file))) {
      copyFile(path.join(pgDist, file), path.join(pgOut, file));
    } else if (file !== 'templating.js') {
      throw new Error(`Missing required pglite file: ${file}`);
    }
  }
  const chunkCount = copyDirFiltered(pgDist, pgOut, (name) => /^chunk-[A-Za-z0-9_-]+\.js$/.test(name));
  const fsCount = copyDirFiltered(
    path.join(pgDist, 'fs'),
    path.join(pgOut, 'fs'),
    (name) => name.endsWith('.js')
  );
  for (const ext of PGLITE_EXTENSIONS) {
    copyFile(path.join(pgDist, `${ext}.tar.gz`), path.join(pgOut, `${ext}.tar.gz`));
  }
  console.log(
    `[sync-vendor] Copied @electric-sql/pglite (${pgCoreFiles.length} core, ${chunkCount} chunks, ${fsCount} fs, ${PGLITE_EXTENSIONS.length} extensions)`
  );

  // 4. sql.js
  const sqlJsDist = path.join(NM, 'sql.js', 'dist');
  copyFile(path.join(sqlJsDist, 'sql-wasm.js'), path.join(VENDOR, 'sql-wasm.js'));
  copyFile(path.join(sqlJsDist, 'sql-wasm.wasm'), path.join(VENDOR, 'sql-wasm.wasm'));
  console.log('[sync-vendor] Copied sql.js (sql-wasm.js, sql-wasm.wasm)');

  // 5. CodeMirror 6 SQL editor bundle via esbuild
  const cm6Entry = path.join(ROOT, 'tools', 'cm6-entry.mjs');
  const cm6Out = path.join(VENDOR, 'cm6-sql.js');
  await esbuild.build({
    entryPoints: [cm6Entry],
    outfile: cm6Out,
    bundle: true,
    format: 'iife',
    minify: true,
    target: ['es2020'],
    logLevel: 'warning',
  });
  const cm6Size = (fs.statSync(cm6Out).size / 1024).toFixed(1);
  console.log(`[sync-vendor] Built shared/vendor/cm6-sql.js (${cm6Size} KiB)`);

  console.log('[sync-vendor] Done.');
}

main().catch((err) => {
  console.error('[sync-vendor] Failed:', err);
  process.exit(1);
});

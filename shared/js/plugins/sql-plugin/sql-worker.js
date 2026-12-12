/**
 * SQL In Depth - Dedicated Web Worker SQL Runtime (`shared/js/plugins/sql-plugin/sql-worker.js`)
 * Runs SQLite 3 (`sql.js` WASM) and PostgreSQL 18.6 (`@electric-sql/pglite` WASM)
 * off the main UI thread so complex joins, recursive CTEs, and WASM compilation
 * never block scrolling, typing, or animations.
 */
/* global importScripts, SqlEngine */
'use strict';

self._IS_SQL_WORKER = true;
self.window = self;

let _bootstrapped = false;

function workerAssetUrl(basePath, cleanPath, assetVersion, lazyManifest) {
  const clean = String(cleanPath || '').replace(/^\/+/, '');
  const base = String(basePath || '').replace(/\/+$/, '');
  const fullPath = base + '/' + clean;
  const manifestKey = fullPath.replace(/^\/+/, '');
  const hash = (lazyManifest && (lazyManifest[manifestKey] || lazyManifest[clean])) || assetVersion || 'pg186-v2';
  return fullPath + (hash ? ('?v=' + encodeURIComponent(hash)) : '');
}

function ensureWorkerLoaded(assetVersion, lazyManifest, sharedBase, courseBase) {
  const sBase = sharedBase || self._SHARED_BASE || '/shared';
  const cBase = courseBase || self._COURSE_BASE || '/sql';
  self._SHARED_BASE = sBase;
  self._COURSE_BASE = cBase;
  if (assetVersion) self._ASSET_VERSION = assetVersion;
  if (lazyManifest) self._LAZY_MANIFEST = lazyManifest;
  if (_bootstrapped && typeof self.SqlEngine !== 'undefined') return;
  importScripts(
    workerAssetUrl(cBase, 'data/datasets.js', assetVersion, lazyManifest),
    workerAssetUrl(sBase, 'vendor/sql-wasm.js', assetVersion, lazyManifest),
    workerAssetUrl(sBase, 'js/plugins/sql-plugin/sql-engine.js', assetVersion, lazyManifest)
  );
  if (self.SqlEngine && typeof self.SqlEngine.onEngineChange === 'function') {
    self.SqlEngine.onEngineChange(function (mode, ready) {
      self.postMessage({
        type: 'engineChange',
        engineMode: mode,
        pgliteReady: Boolean(ready)
      });
    });
  }
  _bootstrapped = true;
}

let _taskQueue = Promise.resolve();

async function handleWorkerAction(action, payload, assetVersion, lazyManifest, sharedBase, courseBase) {
  ensureWorkerLoaded(assetVersion, lazyManifest, sharedBase, courseBase);

  switch (action) {
    case 'initSqlite':
      await self.SqlEngine.initSqlite();
      return { ready: true, engine: 'sqlite' };

    case 'initPglite':
      await self.SqlEngine.initPglite();
      return { ready: true, pgliteReady: self.SqlEngine.isPgliteReady(), engine: 'postgres' };

    case 'setEngineMode':
      return await self.SqlEngine.setEngineMode(payload && payload.mode);

    case 'execute':
      return await self.SqlEngine.execute(
        payload && payload.sql,
        (payload && payload.options) || {}
      );

    case 'introspectSchema':
      return await self.SqlEngine.introspectSchema(payload && payload.datasetId, payload && payload.options);

    case 'resetDataset':
      await self.SqlEngine.resetDataset(payload && payload.datasetId);
      return { reset: true };

    default:
      throw new Error('Unknown SQL Worker action: ' + action);
  }
}

self.onmessage = function (event) {
  const msg = event && event.data ? event.data : {};
  const { id, action, payload, assetVersion, lazyManifest, sharedBase, courseBase } = msg;
  if (!id || !action) return;

  _taskQueue = _taskQueue.then(async function () {
    try {
      const result = await handleWorkerAction(action, payload, assetVersion, lazyManifest, sharedBase, courseBase);
      self.postMessage({
        id,
        ok: true,
        pgliteReady: self.SqlEngine.isPgliteReady(),
        engineMode: self.SqlEngine.getEngineMode(),
        result,
      });
    } catch (err) {
      self.postMessage({
        id,
        ok: false,
        pgliteReady: Boolean(self.SqlEngine && self.SqlEngine.isPgliteReady()),
        engineMode: (self.SqlEngine && self.SqlEngine.getEngineMode()) || 'sqlite',
        error: err && err.message ? err.message : String(err),
      });
    }
  });
};

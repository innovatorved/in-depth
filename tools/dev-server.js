#!/usr/bin/env node
/**
 * Lightweight Node Static Dev Server for dist/
 * - Native HTTP 206 Partial Content (Range) support for Linux EROFS & media testing
 * - SPA hub rewrites matching _redirects
 * - Correct WASM, font, SVG, JSON, and JS/CSS MIME types
 *
 * Usage: node tools/dev-server.js [--port=8000] [--dir=dist]
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const portArg = (process.argv.find(a => a.startsWith('--port=')) || '').split('=')[1];
const dirArg = (process.argv.find(a => a.startsWith('--dir=')) || '').split('=')[1];
const PORT = Number(portArg || process.env.PORT || 8000);
const SERVE_DIR = path.resolve(ROOT, dirArg || 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.erofs': 'application/octet-stream',
  '.mp3': 'audio/mpeg',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

const SPA_HUB_RE = /^\/(system-design|dsa|sql|cmdline)\/(roadmap|challenges|sandbox|dashboard|glossary|projects|postgres|linux)(\/.*)?$/;

function resolveFilePath(urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0]);
  const safePath = path.normalize(clean).replace(/^(\.\.[/\\])+/, '');
  let candidate = path.join(SERVE_DIR, safePath);

  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    const idx = path.join(candidate, 'index.html');
    if (fs.existsSync(idx)) return idx;
  }
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }
  if (fs.existsSync(candidate + '.html') && fs.statSync(candidate + '.html').isFile()) {
    return candidate + '.html';
  }

  // SPA hub rewrite fallback
  const hubMatch = clean.match(SPA_HUB_RE);
  if (hubMatch) {
    const hubIndex = path.join(SERVE_DIR, hubMatch[1], hubMatch[2], 'index.html');
    if (fs.existsSync(hubIndex)) return hubIndex;
  }

  return null;
}

const server = http.createServer((req, res) => {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain' });
    res.end('Method Not Allowed');
    return;
  }

  const filePath = resolveFilePath(req.url || '/');
  if (!filePath) {
    const notFound = path.join(SERVE_DIR, '404.html');
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    if (method === 'HEAD') return res.end();
    if (fs.existsSync(notFound)) {
      fs.createReadStream(notFound).pipe(res);
    } else {
      res.end('404 Not Found');
    }
    return;
  }

  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const rangeHeader = req.headers.range;

  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      return res.end();
    }
    let start = match[1] ? parseInt(match[1], 10) : 0;
    let end = match[2] ? parseInt(match[2], 10) : stat.size - 1;
    if (!match[1] && match[2]) {
      start = Math.max(0, stat.size - parseInt(match[2], 10));
      end = stat.size - 1;
    }
    if (start >= stat.size || end >= stat.size || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      return res.end();
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Type': contentType,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Cache-Control': 'no-cache'
    });
    if (method === 'HEAD') return res.end();
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache'
  });
  if (method === 'HEAD') return res.end();
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Serving ${path.relative(ROOT, SERVE_DIR) || '.'} at http://127.0.0.1:${PORT} (HTTP 206 Range + SPA rewrites enabled)`);
});

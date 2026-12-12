#!/usr/bin/env node
/**
 * Unified Build Orchestrator for In-Depth Engineering Series
 * 1. Syncs vendor bundles (tools/sync-vendor.js)
 * 2. Cleans dist/
 * 3. Copies shared/, courses/<c>/{data,js,css,assets}, portal/*, root Cloudflare & metadata files
 * 4. Generates per-course manifests (tools/stamp-assets.js)
 * 5. Prerenders all courses + portal (tools/generate-static.js)
 * 6. Generates cross-course search index (tools/generate-search-index.js)
 * 7. Generates sitemap.xml, robots.txt, llms.txt & ai-catalog.json (tools/generate-sitemap.js)
 * 8. Stamps all HTML assets in dist/ with content hashes (?v=<sha1>)
 * 9. Prints dist/ summary and asserts Cloudflare Pages limits (< 20,000 files, largest < 25 MiB)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const { generateManifests, stampDistHtml } = require('./stamp-assets');
const { generateStatic } = require('./generate-static');
const { generateSearchIndex } = require('./generate-search-index');
const { generateSitemapAndDiscovery } = require('./generate-sitemap');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const MAX_FILES = 20000;
const MAX_SINGLE_FILE_BYTES = 25 * 1024 * 1024; // 25 MiB Cloudflare Pages hard limit

function computeDistStats(dir) {
  let fileCount = 0;
  let totalBytes = 0;
  let largestFile = { path: '', bytes: 0 };

  function walk(cur) {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const size = fs.statSync(full).size;
        fileCount++;
        totalBytes += size;
        if (size > largestFile.bytes) {
          largestFile = { path: path.relative(dir, full), bytes: size };
        }
      }
    }
  }
  walk(dir);
  return { fileCount, totalBytes, largestFile };
}

function main() {
  const t0 = Date.now();
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'courses.config.json'), 'utf8'));

  // 1. Sync vendor bundles
  console.log('Step 1/7: Syncing vendor bundles...');
  execFileSync(process.execPath, [path.join(__dirname, 'sync-vendor.js')], {
    cwd: ROOT,
    stdio: 'inherit'
  });

  // 2. Clean dist/
  console.log('\nStep 2/7: Cleaning dist/ and copying static assets...');
  if (fs.existsSync(DIST)) {
    fs.rmSync(DIST, { recursive: true, force: true });
  }
  fs.mkdirSync(DIST, { recursive: true });

  // Copy shared/
  const sharedSrc = path.join(ROOT, 'shared');
  if (fs.existsSync(sharedSrc)) {
    fs.cpSync(sharedSrc, path.join(DIST, 'shared'), { recursive: true });
  }

  // Copy per-course static assets: data, js, css, assets (excluding any mp3s)
  for (const course of config.courses) {
    const courseSrc = path.join(ROOT, 'courses', course.id);
    const courseDest = path.join(DIST, course.id);
    fs.mkdirSync(courseDest, { recursive: true });

    for (const sub of ['data', 'js', 'css', 'assets']) {
      const srcSub = path.join(courseSrc, sub);
      if (fs.existsSync(srcSub)) {
        fs.cpSync(srcSub, path.join(courseDest, sub), {
          recursive: true,
          filter: (srcPath) => !srcPath.endsWith('.mp3')
        });
      }
    }
  }

  // Copy portal/* to dist/ root
  const portalSrc = path.join(ROOT, 'portal');
  if (fs.existsSync(portalSrc)) {
    fs.cpSync(portalSrc, DIST, { recursive: true });
  }

  // Copy root Cloudflare & metadata files
  const rootFiles = ['_headers', '_redirects', '_routes.json', 'CNAME', 'preview-sw.js', 'favicon.svg', '.well-known'];
  for (const item of rootFiles) {
    const src = path.join(ROOT, item);
    if (fs.existsSync(src)) {
      fs.cpSync(src, path.join(DIST, item), { recursive: true });
    }
  }

  // 3. Generate per-course manifests (before SSG so SITE_COUNTS is available)
  console.log('\nStep 3/7: Generating per-course manifests...');
  generateManifests({ root: ROOT, distDir: DIST, check: false });

  // 4. Prerender all courses & portal into dist/
  console.log('\nStep 4/7: Prerendering static HTML pages...');
  generateStatic({ root: ROOT, distDir: DIST });

  // 5. Generate unified cross-course search index
  console.log('\nStep 5/7: Generating cross-course search index...');
  generateSearchIndex({ root: ROOT, distDir: DIST });

  // 6. Generate sitemap.xml, robots.txt, llms.txt & ai-catalog.json
  console.log('\nStep 6/7: Generating sitemap, robots.txt, llms.txt & ai-catalog...');
  generateSitemapAndDiscovery({ root: ROOT, distDir: DIST });

  // 7. Stamp all HTML files in dist/ with ?v=<hash>
  console.log('\nStep 7/7: Stamping HTML asset URLs with content hashes...');
  const stampRes = stampDistHtml({ root: ROOT, distDir: DIST, check: false });
  console.log(`✓ Stamped ${stampRes.stale}/${stampRes.totalHtml} HTML files in dist/`);

  // Summary & Cloudflare Pages limits check
  const stats = computeDistStats(DIST);
  const totalMiB = (stats.totalBytes / (1024 * 1024)).toFixed(2);
  const largestMiB = (stats.largestFile.bytes / (1024 * 1024)).toFixed(2);
  const elapsedSec = ((Date.now() - t0) / 1000).toFixed(2);

  console.log('\n═══════════════════════════════════════════════════════════');
  console.log('  In-Depth Engineering Series — Build Summary');
  console.log('═══════════════════════════════════════════════════════════');
  console.log(`  Total files  : ${stats.fileCount.toLocaleString()} (limit: ${MAX_FILES.toLocaleString()})`);
  console.log(`  Total size   : ${totalMiB} MiB`);
  console.log(`  Largest file : ${stats.largestFile.path} (${largestMiB} MiB, limit: 25.00 MiB)`);
  console.log(`  Build time   : ${elapsedSec}s`);
  console.log('═══════════════════════════════════════════════════════════');

  if (stats.fileCount >= MAX_FILES) {
    console.error(`✖ Build failed: dist/ has ${stats.fileCount} files (must be < ${MAX_FILES})`);
    process.exit(1);
  }
  if (stats.largestFile.bytes >= MAX_SINGLE_FILE_BYTES) {
    console.error(`✖ Build failed: largest file ${stats.largestFile.path} is ${largestMiB} MiB (must be < 25 MiB)`);
    process.exit(1);
  }

  console.log('✓ Build succeeded and passed all Cloudflare Pages size/file limits.');
}

main();

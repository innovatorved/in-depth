#!/usr/bin/env node
/**
 * Unified Asset Stamper & Per-Course Manifest Generator
 * - Computes content hashes for /shared/* and per-course /<course>/data/* + /<course>/js/*
 * - Emits dist/<course>/manifest.js (window.ASSET_VERSION, window.LAZY_MANIFEST, window.SITE_COUNTS)
 * - Stamps every local <script src> and <link href> (.js / .css) in dist/**\/*.html with ?v=<hash>
 *
 * Usage:
 *   node tools/stamp-assets.js           # Generate manifests & stamp HTML in dist/
 *   node tools/stamp-assets.js --check   # Exit 1 if any manifest or HTML in dist/ is stale
 */
'use strict';

const fs = require('fs');
const vm = require('vm');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');

function hashBuffer(buf) {
  const normalized = buf.toString('utf8').replace(/\r\n/g, '\n');
  return crypto.createHash('sha1').update(normalized).digest('hex').slice(0, 10);
}

function hashDir(dir) {
  if (!fs.existsSync(dir)) return '0';
  const h = crypto.createHash('sha1');
  const entries = fs.readdirSync(dir).sort();
  for (const f of entries) {
    const abs = path.join(dir, f);
    if (fs.statSync(abs).isFile()) {
      h.update(f).update(fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n'));
    }
  }
  return h.digest('hex').slice(0, 10);
}

function findHtmlFiles(dir, rel = '', out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relPath = rel ? path.join(rel, entry.name) : entry.name;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      findHtmlFiles(fullPath, relPath, out);
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      out.push(relPath);
    }
  }
  return out;
}

function buildCourseManifest(root, distDir, course) {
  const courseSrcDir = path.join(root, 'courses', course.id);
  const courseDistDir = path.join(distDir, course.id);
  const manifest = {};
  const win = { MODULE_CONTENT: {}, QUESTION_BANK: {} };

  // Per-module lazy content & question banks
  for (const sub of ['data/content', 'data/questions']) {
    const abs = path.join(courseSrcDir, sub);
    if (!fs.existsSync(abs)) continue;
    for (const f of fs.readdirSync(abs).filter(f => f.endsWith('.js')).sort()) {
      const buf = fs.readFileSync(path.join(abs, f));
      manifest[`${sub}/${f}`] = hashBuffer(buf);
      try {
        vm.runInNewContext(buf.toString('utf8'), { window: win });
      } catch (e) {
        console.warn(`  ! [${course.id}] Could not eval ${sub}/${f} for counts: ${e.message}`);
      }
    }
  }

  // Per-course optional data files
  const extraDataFiles = [
    'data/implementations_code.js',
    'data/guided_labs.js',
    'data/topic_guided_labs.js',
    'data/datasets.js',
    'data/pg_mastery_curriculum.js',
    'data/whiteboard-blueprints.js',
    'data/projects.js',
    'data/glossary.js',
    'data/roadmap.js',
    'data/challenges.js',
    'data/srs-cards.js'
  ];
  for (const rel of extraDataFiles) {
    const abs = path.join(courseSrcDir, rel);
    if (fs.existsSync(abs)) {
      manifest[rel] = hashBuffer(fs.readFileSync(abs));
    }
  }

  // Per-course simulator scripts
  const sims = new Set();
  const jsDir = path.join(courseSrcDir, 'js');
  if (fs.existsSync(jsDir)) {
    for (const f of fs.readdirSync(jsDir).filter(f => f.endsWith('.js')).sort()) {
      const abs = path.join(jsDir, f);
      const buf = fs.readFileSync(abs);
      manifest[`js/${f}`] = hashBuffer(buf);
      if (/^simulators.*\.js$/.test(f)) {
        const text = buf.toString('utf8');
        for (const m of text.matchAll(/window\.SIMULATORS(?:\[['"]([^'"]+)['"]\]|\.(\w+))\s*=/g)) {
          sims.add(m[1] || m[2]);
        }
        for (const m of text.matchAll(/["']?id["']?\s*:\s*["'](sim-[^"']+)["']/g)) {
          sims.add(m[1]);
        }
      }
    }
  }

  // Shared vendor files referenced via Lazy.load(...)
  const sharedVendorFiles = [
    'vendor/code-lab.js',
    'vendor/code-lab.css',
    'vendor/guided-lab.js',
    'vendor/code-lab-linux.js',
    'vendor/cm6-sql.js'
  ];
  for (const rel of sharedVendorFiles) {
    const abs = path.join(distDir, 'shared', rel);
    const fallbackAbs = path.join(root, 'shared', rel);
    const target = fs.existsSync(abs) ? abs : fallbackAbs;
    if (fs.existsSync(target)) {
      const h = hashBuffer(fs.readFileSync(target));
      manifest[`shared/${rel}`] = h;
      manifest[rel] = h;
    }
  }

  // Compute course counts
  const videos = new Set();
  for (const m of Object.values(win.MODULE_CONTENT)) {
    if (!m || typeof m !== 'object') continue;
    for (const u of Object.values(m)) {
      if (!u || typeof u !== 'object') continue;
      if (u.video && u.video.youtubeId) videos.add(u.video.youtubeId);
      if (Array.isArray(u.videos)) {
        u.videos.forEach(v => { if (v && v.youtubeId) videos.add(v.youtubeId); });
      }
    }
  }
  const questions = Object.values(win.QUESTION_BANK).reduce((n, qs) => n + (Array.isArray(qs) ? qs.length : 0), 0);

  const site = { CURRICULUM_DATA: null, IMPLEMENTATIONS_DATA: {}, CHALLENGES_DATA: [] };
  for (const f of ['data/curriculum.js', 'data/implementations_code.js', 'data/challenges.js']) {
    const abs = path.join(courseSrcDir, f);
    if (fs.existsSync(abs)) {
      vm.runInNewContext(fs.readFileSync(abs, 'utf8'), { window: site });
    }
  }
  const topics = (site.CURRICULUM_DATA?.parts || []).reduce(
    (n, p) => n + (p.modules || []).reduce((k, m) => k + (m.units || []).length, 0),
    0
  );
  const counts = {
    topics,
    simulators: sims.size,
    builds: Object.keys(site.IMPLEMENTATIONS_DATA || {}).length,
    challenges: (site.CHALLENGES_DATA || []).length,
    videos: videos.size,
    questions
  };

  const assetVer = hashDir(path.join(courseSrcDir, 'data', 'archive'));
  const content = `/**
 * ${course.title} — Dynamic Asset & Content Manifest
 * Auto-generated by tools/stamp-assets.js — DO NOT EDIT MANUALLY
 */
window.ASSET_VERSION = ${JSON.stringify(assetVer)};
window.LAZY_MANIFEST = ${JSON.stringify(manifest)};
window.SITE_COUNTS = ${JSON.stringify(counts)};
`;

  const outPath = path.join(courseDistDir, 'manifest.js');
  return { outPath, content, counts };
}

function generateManifests(options = {}) {
  const root = options.root || ROOT;
  const distDir = options.distDir || path.join(root, 'dist');
  const check = Boolean(options.check);
  const config = JSON.parse(fs.readFileSync(path.join(root, 'courses.config.json'), 'utf8'));

  let stale = 0;
  const allCounts = {};

  for (const course of config.courses) {
    const { outPath, content, counts } = buildCourseManifest(root, distDir, course);
    allCounts[course.id] = counts;
    const existing = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : '';
    if (existing !== content) {
      stale++;
      if (!check) {
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, content, 'utf8');
      }
      console.log(`${check ? 'stale' : 'stamped'}: ${path.relative(root, outPath)} (${counts.topics} topics, ${counts.builds} builds, ${counts.simulators} sims)`);
    }
  }
  return { stale, allCounts };
}

function stampDistHtml(options = {}) {
  const root = options.root || ROOT;
  const distDir = options.distDir || path.join(root, 'dist');
  const check = Boolean(options.check);

  if (!fs.existsSync(distDir)) {
    throw new Error(`dist/ directory not found at ${distDir}. Run npm run build first.`);
  }

  const hashCache = new Map();
  function getHash(abs) {
    if (!hashCache.has(abs)) {
      hashCache.set(abs, hashBuffer(fs.readFileSync(abs)));
    }
    return hashCache.get(abs);
  }

  const htmlFiles = findHtmlFiles(distDir).sort();
  let stale = 0;

  for (const rel of htmlFiles) {
    const file = path.join(distDir, rel);
    const src = fs.readFileSync(file, 'utf8');
    const out = src.replace(
      /(<(?:script|link)\b[^>]*?\s(?:src|href)=")([^"?#]+\.(?:js|css))(?:\?v=[\w]+)?(")/g,
      (all, pre, url, post) => {
        if (/^(?:https?:)?\/\//i.test(url)) return all;
        const abs = url.startsWith('/')
          ? path.join(distDir, url.replace(/^\/+/, ''))
          : path.resolve(path.dirname(file), url);
        if (!fs.existsSync(abs)) {
          return all;
        }
        return `${pre}${url}?v=${getHash(abs)}${post}`;
      }
    );
    if (out !== src) {
      stale++;
      if (!check) fs.writeFileSync(file, out, 'utf8');
    }
  }

  return { stale, totalHtml: htmlFiles.length };
}

function runStamp(options = {}) {
  const check = options.check ?? process.argv.includes('--check');
  const manifestRes = generateManifests({ ...options, check });
  const htmlRes = stampDistHtml({ ...options, check });
  const totalStale = manifestRes.stale + htmlRes.stale;

  if (check) {
    if (totalStale > 0) {
      console.error(`\n✖ Asset stamp check failed: ${totalStale} stale file(s) across ${htmlRes.totalHtml} HTML files.`);
      process.exit(1);
    }
    console.log(`✓ Asset stamp check passed: 0 stale files across ${htmlRes.totalHtml} HTML files.`);
  } else {
    console.log(`✓ Asset stamping complete: ${manifestRes.stale} manifest(s) + ${htmlRes.stale}/${htmlRes.totalHtml} HTML file(s) stamped.`);
  }
  return { ...manifestRes, ...htmlRes };
}

if (require.main === module) {
  runStamp();
}

module.exports = { generateManifests, stampDistHtml, runStamp };

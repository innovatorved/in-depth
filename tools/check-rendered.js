#!/usr/bin/env node
/**
 * Unified Rendered Static HTML QA & SEO Quality Gate
 * Validates all pre-rendered HTML files in dist/ across portal + all 4 courses:
 *  - Portal index.html & 404.html canonical, GA4, and course links
 *  - Every course home, topic, build, and hub page canonical & structure
 *  - Inline window.COURSE injected before course-context.js, storage.js, init.js
 *  - Zero unprefixed href="/topic/, href="/roadmap/, src="/data/, src="/js/vendor/
 *  - Zero legacy *-in-depth.vedgupta.in hosts and zero old GA4 measurement IDs
 *  - Zero consecutive duplicate paragraphs & zero raw Markdown leaks in .intuition__body
 *  - Precomputed audio narration durations (no frozen --:--)
 *  - Unified search-index.json, sitemap.xml, robots.txt, llms.txt, ai-catalog.json present
 *
 * Usage: node tools/check-rendered.js
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'courses.config.json'), 'utf8'));
const ORIGIN = config.site.origin.replace(/\/+$/, '');

const OLD_GA_IDS = ['G-GF7VK3LRPJ', 'G-ZXCPY54BY7', 'G-2FNW1QBMLV'];
const LEGACY_HOSTS_RE = /(?:system-design|dsa|sql|cmdline)-in-depth\.vedgupta\.in/i;
const UNPREFIXED_LINK_PATTERNS = [
  { name: 'href="/topic/', re: /\bhref="\/topic\//i },
  { name: 'href="/roadmap/', re: /\bhref="\/roadmap\//i },
  { name: 'href="/challenges/', re: /\bhref="\/challenges\//i },
  { name: 'href="/sandbox/', re: /\bhref="\/sandbox\//i },
  { name: 'href="/dashboard/', re: /\bhref="\/dashboard\//i },
  { name: 'href="/glossary/', re: /\bhref="\/glossary\//i },
  { name: 'href="/projects/', re: /\bhref="\/projects\//i },
  { name: 'href="/build/', re: /\bhref="\/build\//i },
  { name: 'src="/data/', re: /\bsrc="\/data\//i },
  { name: 'src="/js/vendor/', re: /\bsrc="\/js\/vendor\//i },
  { name: 'href="/css/', re: /\bhref="\/css\//i }
];

const errors = [];
let checkedPages = 0;

function reportError(file, msg) {
  errors.push(`  ✖ [${file}] ${msg}`);
}

function checkGlobalGuardrails(relFile, html) {
  for (const gaId of OLD_GA_IDS) {
    if (html.includes(gaId)) {
      reportError(relFile, `Found legacy GA4 measurement ID ${gaId}`);
    }
  }
  const hostMatch = html.match(LEGACY_HOSTS_RE);
  if (hostMatch) {
    reportError(relFile, `Found legacy host reference: ${hostMatch[0]}`);
  }
  for (const pat of UNPREFIXED_LINK_PATTERNS) {
    if (pat.re.test(html)) {
      reportError(relFile, `Found unprefixed path attribute ${pat.name}`);
    }
  }
}

function checkCourseScriptOrder(relFile, html) {
  const courseIdx = html.indexOf('window.COURSE =');
  const ctxIdx = html.indexOf('/shared/js/course-context.js');
  const storageIdx = html.indexOf('/shared/js/storage.js');
  const initIdx = html.indexOf('/shared/js/init.js');
  if (courseIdx === -1 || ctxIdx === -1 || storageIdx === -1 || initIdx === -1) {
    reportError(relFile, 'Missing required head bootstrap scripts (window.COURSE, course-context.js, storage.js, init.js)');
    return;
  }
  if (!(courseIdx < ctxIdx && ctxIdx < storageIdx && storageIdx < initIdx)) {
    reportError(relFile, 'Head script order invalid: window.COURSE must precede course-context.js -> storage.js -> init.js');
  }
  const subSimMatch = html.match(/\/js\/simulators-[^"']+\.js/);
  if (subSimMatch) {
    const baseSimIdx = html.indexOf('/js/simulators.js');
    const subSimIdx = html.indexOf(subSimMatch[0]);
    if (baseSimIdx === -1 || baseSimIdx > subSimIdx) {
      reportError(relFile, `Simulator sub-bundle (${subSimMatch[0]}) loaded without base /js/simulators.js before it`);
    }
  }
}

function checkDuplicateParagraphs(relFile, html) {
  const pMatches = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(m => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(text => text.length > 25);

  for (let i = 0; i < pMatches.length - 1; i++) {
    const cur = pMatches[i];
    const next = pMatches[i + 1];
    if (cur === next || (cur.length > 45 && next.length > 45 && cur.slice(0, 45) === next.slice(0, 45))) {
      reportError(relFile, `Consecutive duplicate paragraph detected: "${cur.slice(0, 60)}..."`);
      break;
    }
  }
}

function checkMarkdownLeaks(relFile, html) {
  const intuitionMatch = html.match(/class="intuition__body">([\s\S]*?)<\/div>/i);
  if (intuitionMatch) {
    const intuition = intuitionMatch[1];
    if (/\*\*[^*]+?\*\*/.test(intuition)) {
      reportError(relFile, 'Raw Markdown bold (**...**) leaked into .intuition__body');
    }
    const stripped = intuition.replace(/<code>[\s\S]*?<\/code>/gi, '').replace(/<pre>[\s\S]*?<\/pre>/gi, '');
    if (/`[^`\n]+`/.test(stripped)) {
      reportError(relFile, 'Raw Markdown backticks (`...`) leaked into .intuition__body');
    }
  }
}

function checkTagSpacing(relFile, html) {
  const badgeMatch = html.match(/class="lesson-header__badge">([\s\S]*?)<\/div>/i);
  if (badgeMatch && /<span\b[^>]*>[^<]+<\/span><span\b/i.test(badgeMatch[1])) {
    reportError(relFile, 'Tag chips concatenated without whitespace separator in .lesson-header__badge');
  }
}

function checkAudioDuration(relFile, html) {
  const audioMatch = html.match(/id="audio-time-[^"]+">([^<]+)<\/span>/i);
  if (audioMatch && audioMatch[1].trim().includes('--:--')) {
    reportError(relFile, `Audio player duration frozen at "${audioMatch[1].trim()}"`);
  }
}

function main() {
  if (!fs.existsSync(DIST)) {
    console.error('✖ dist/ directory not found. Run `npm run build` first.');
    process.exit(1);
  }

  // 1. Check required discovery & root files
  for (const rel of ['index.html', '404.html', '_headers', '_redirects', 'CNAME', 'preview-sw.js', 'sitemap.xml', 'robots.txt', 'llms.txt', '.well-known/ai-catalog.json', 'shared/search-index.json']) {
    if (!fs.existsSync(path.join(DIST, rel))) {
      reportError(rel, 'Required dist/ output file missing');
    }
  }

  // Validate search-index.json
  const searchIdxPath = path.join(DIST, 'shared', 'search-index.json');
  if (fs.existsSync(searchIdxPath)) {
    try {
      const idx = JSON.parse(fs.readFileSync(searchIdxPath, 'utf8'));
      if (idx.version !== 1 || !Array.isArray(idx.items) || idx.items.length < 741) {
        reportError('shared/search-index.json', `Expected version 1 with >= 741 items (got ${idx.items?.length})`);
      }
    } catch (e) {
      reportError('shared/search-index.json', `Invalid JSON: ${e.message}`);
    }
  }

  // 2. Check Portal index.html & 404.html
  for (const portalFile of ['index.html', '404.html']) {
    const abs = path.join(DIST, portalFile);
    if (!fs.existsSync(abs)) continue;
    checkedPages++;
    const html = fs.readFileSync(abs, 'utf8');
    checkGlobalGuardrails(portalFile, html);
    if (portalFile === 'index.html') {
      if (!html.includes(`<link rel="canonical" href="${ORIGIN}/">`)) {
        reportError('index.html', `Missing canonical ${ORIGIN}/`);
      }
      if (!html.includes('G-SZ26BQZCQ7')) {
        reportError('index.html', 'Missing GA4 measurement ID G-SZ26BQZCQ7');
      }
      for (const c of config.courses) {
        if (!html.includes(`href="${c.basePath}/"`)) {
          reportError('index.html', `Missing link to ${c.basePath}/`);
        }
      }
    }
  }

  // 3. Check all 4 courses
  for (const course of config.courses) {
    const bp = course.basePath;
    const courseDist = path.join(DIST, course.id);

    // Course landing page
    const homeRel = `${course.id}/index.html`;
    const homePath = path.join(courseDist, 'index.html');
    if (!fs.existsSync(homePath)) {
      reportError(homeRel, 'Course index.html missing');
    } else {
      checkedPages++;
      const html = fs.readFileSync(homePath, 'utf8');
      checkGlobalGuardrails(homeRel, html);
      checkCourseScriptOrder(homeRel, html);

      if (!html.includes(`<link rel="canonical" href="${ORIGIN}${bp}/">`)) {
        reportError(homeRel, `Missing canonical ${ORIGIN}${bp}/`);
      }
      if (!html.includes('"@type": "WebSite"') && !html.includes('"@type":"WebSite"')) {
        reportError(homeRel, 'Missing Schema.org WebSite JSON-LD');
      }
      const topicLinkRe = new RegExp(`href="${bp.replace('/', '\\/')}/topic/[^"]+/"`, 'g');
      const topicLinks = [...html.matchAll(topicLinkRe)];
      if (topicLinks.length < 100) {
        reportError(homeRel, `Course landing has only ${topicLinks.length} ${bp}/topic/ links (< 100 required)`);
      }
      checkDuplicateParagraphs(homeRel, html);
    }

    // Course manifest.js & llms.txt
    if (!fs.existsSync(path.join(courseDist, 'manifest.js'))) {
      reportError(`${course.id}/manifest.js`, 'Course manifest.js missing');
    }
    if (!fs.existsSync(path.join(courseDist, 'llms.txt'))) {
      reportError(`${course.id}/llms.txt`, 'Course llms.txt missing');
    }

    // Course topic pages
    const topicDir = path.join(courseDist, 'topic');
    if (fs.existsSync(topicDir)) {
      for (const slug of fs.readdirSync(topicDir).sort()) {
        const pagePath = path.join(topicDir, slug, 'index.html');
        if (!fs.existsSync(pagePath)) continue;
        checkedPages++;
        const rel = `${course.id}/topic/${slug}/index.html`;
        const html = fs.readFileSync(pagePath, 'utf8');

        checkGlobalGuardrails(rel, html);
        checkCourseScriptOrder(rel, html);

        const expectedCanonical = `<link rel="canonical" href="${ORIGIN}${bp}/topic/${slug}/">`;
        if (!html.includes(expectedCanonical)) {
          reportError(rel, `Missing canonical ${ORIGIN}${bp}/topic/${slug}/`);
        }

        const readerMatch = html.match(/id="reader"[^>]*>([\s\S]*?)<\/div>\s*(?:<footer\b|<\/main>)/i);
        if (!readerMatch) {
          reportError(rel, 'Missing #reader container');
        } else {
          const text = readerMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          const words = text ? text.split(/\s+/).length : 0;
          if (words < 200) {
            reportError(rel, `Word count too low: ${words} words (< 200 required)`);
          }
        }

        checkDuplicateParagraphs(rel, html);
        checkMarkdownLeaks(rel, html);
        checkTagSpacing(rel, html);
        checkAudioDuration(rel, html);
      }
    }

    // Course build pages
    const buildDir = path.join(courseDist, 'build');
    if (fs.existsSync(buildDir)) {
      for (const buildId of fs.readdirSync(buildDir).sort()) {
        const pagePath = path.join(buildDir, buildId, 'index.html');
        if (!fs.existsSync(pagePath)) continue;
        checkedPages++;
        const rel = `${course.id}/build/${buildId}/index.html`;
        const html = fs.readFileSync(pagePath, 'utf8');
        checkGlobalGuardrails(rel, html);
        checkCourseScriptOrder(rel, html);

        const expectedCanonical = `<link rel="canonical" href="${ORIGIN}${bp}/build/${buildId}/">`;
        if (!html.includes(expectedCanonical)) {
          reportError(rel, `Missing canonical ${ORIGIN}${bp}/build/${buildId}/`);
        }
        checkDuplicateParagraphs(rel, html);
      }
    }

    // Course hub pages
    for (const hub of course.hubs || []) {
      const hubPath = path.join(courseDist, hub, 'index.html');
      const rel = `${course.id}/${hub}/index.html`;
      if (!fs.existsSync(hubPath)) {
        reportError(rel, 'Missing prerendered hub page');
      } else {
        checkedPages++;
        const html = fs.readFileSync(hubPath, 'utf8');
        checkGlobalGuardrails(rel, html);
        checkCourseScriptOrder(rel, html);
      }
    }
  }

  console.log(`\nChecked ${checkedPages} rendered static HTML pages in dist/ across portal + ${config.courses.length} courses.`);
  if (errors.length > 0) {
    console.error(`\n✖ Failed with ${errors.length} error(s):`);
    errors.slice(0, 50).forEach(e => console.error(e));
    if (errors.length > 50) {
      console.error(`  ... and ${errors.length - 50} more errors.`);
    }
    process.exit(1);
  }

  console.log(`✓ All ${checkedPages} rendered HTML pages passed QA & guardrail checks!`);
}

main();

#!/usr/bin/env node
/**
 * Unified Sitemap, robots.txt, llms.txt & AI Catalog Generator
 * Emits:
 *   - dist/sitemap.xml (portal + all 4 courses)
 *   - dist/robots.txt
 *   - dist/llms.txt (master index)
 *   - dist/<course>/llms.txt (per-course catalog)
 *   - dist/.well-known/ai-catalog.json
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function loadCourseData(root, courseId) {
  const ctx = {
    window: {
      CURRICULUM_DATA: null,
      IMPLEMENTATIONS_DATA: {},
      CHALLENGES_DATA: []
    },
    console
  };
  ctx.window.window = ctx.window;

  const dataDir = path.join(root, 'courses', courseId, 'data');
  for (const file of ['curriculum.js', 'implementations_code.js', 'challenges.js']) {
    const abs = path.join(dataDir, file);
    if (fs.existsSync(abs)) {
      vm.runInNewContext(fs.readFileSync(abs, 'utf8'), ctx);
    }
  }
  return ctx.window;
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function generateSitemapAndDiscovery(options = {}) {
  const root = options.root || ROOT;
  const distDir = options.distDir || path.join(root, 'dist');
  const config = JSON.parse(fs.readFileSync(path.join(root, 'courses.config.json'), 'utf8'));
  const origin = config.site.origin.replace(/\/+$/, '');
  const defaultLastmod = new Date().toISOString().slice(0, 10);

  const sitemapUrls = [
    { loc: `${origin}/`, priority: '1.0', changefreq: 'weekly', lastmod: defaultLastmod }
  ];

  const masterLlmsLines = [
    `# ${config.site.name}`,
    '',
    `> Four open-source interactive engineering courses from first principles, unified at ${origin}/`,
    '',
    '## Courses',
    ''
  ];

  let totalTopics = 0;
  let totalBuilds = 0;

  for (const course of config.courses) {
    const data = loadCourseData(root, course.id);
    const curriculum = data.CURRICULUM_DATA;
    const impls = data.IMPLEMENTATIONS_DATA || {};
    const challenges = Array.isArray(data.CHALLENGES_DATA) ? data.CHALLENGES_DATA : [];
    const basePath = course.basePath || `/${course.id}`;
    const courseOrigin = `${origin}${basePath}`;

    // Course landing + hubs
    sitemapUrls.push({ loc: `${courseOrigin}/`, priority: '0.9', changefreq: 'weekly', lastmod: defaultLastmod });
    const hubs = Array.isArray(course.hubs) ? course.hubs : ['roadmap', 'challenges', 'sandbox', 'dashboard', 'glossary', 'projects'];
    for (const hub of hubs) {
      sitemapUrls.push({
        loc: `${courseOrigin}/${hub}/`,
        priority: hub === 'dashboard' || hub === 'glossary' ? '0.7' : '0.8',
        changefreq: 'weekly',
        lastmod: defaultLastmod
      });
    }

    // Per-course llms.txt
    const courseLlms = [
      `# ${course.title}`,
      '',
      `> ${course.tagline}`,
      '',
      `- Course Home: ${courseOrigin}/`,
      `- Master Series Index: ${origin}/llms.txt`,
      `- Runtime: ${course.runtimeBadge || 'Interactive Browser Labs'}`,
      '',
      '## Interactive Hubs',
      ...hubs.map(h => `- ${courseOrigin}/${h}/`),
      '',
      '## Curriculum Topics',
      ''
    ];

    let courseTopicCount = 0;
    for (const part of curriculum?.parts || []) {
      courseLlms.push(`### ${part.title}`);
      for (const mod of part.modules || []) {
        courseLlms.push(`#### ${mod.number} ${mod.title}`);
        for (const unit of mod.units || []) {
          if (!unit || !unit.slug) continue;
          courseTopicCount++;
          const url = `${courseOrigin}/topic/${unit.slug}/`;
          sitemapUrls.push({
            loc: url,
            priority: '0.8',
            changefreq: 'weekly',
            lastmod: unit.archive?.updated || defaultLastmod
          });
          courseLlms.push(`- [${unit.title}](${url})`);
        }
        courseLlms.push('');
      }
    }

    const buildEntries = Object.entries(impls);
    if (buildEntries.length > 0) {
      courseLlms.push('## Interactive Build Labs', '');
      for (const [buildId, build] of buildEntries) {
        const url = `${courseOrigin}/build/${buildId}/`;
        sitemapUrls.push({
          loc: url,
          priority: '0.8',
          changefreq: 'weekly',
          lastmod: defaultLastmod
        });
        courseLlms.push(`- [${(build && build.title) || buildId}](${url})`);
      }
      courseLlms.push('');
    }

    for (const ch of challenges) {
      if (!ch || !ch.id) continue;
      sitemapUrls.push({
        loc: `${courseOrigin}/challenges/${ch.id}/`,
        priority: '0.7',
        changefreq: 'weekly',
        lastmod: defaultLastmod
      });
    }

    totalTopics += courseTopicCount;
    totalBuilds += buildEntries.length;

    const courseLlmsPath = path.join(distDir, course.id, 'llms.txt');
    fs.mkdirSync(path.dirname(courseLlmsPath), { recursive: true });
    fs.writeFileSync(courseLlmsPath, courseLlms.join('\n'), 'utf8');

    masterLlmsLines.push(
      `- **${course.title}** (${courseTopicCount} topics, ${buildEntries.length} builds)`,
      `  - Home: ${courseOrigin}/`,
      `  - Full Catalog: ${courseOrigin}/llms.txt`,
      `  - Description: ${course.tagline}`,
      ''
    );
  }

  masterLlmsLines.push(
    '## Totals',
    `- Courses: ${config.courses.length}`,
    `- Topics: ${totalTopics}`,
    `- Interactive Build Labs: ${totalBuilds}`,
    `- Sitemap: ${origin}/sitemap.xml`,
    `- AI Catalog: ${origin}/.well-known/ai-catalog.json`,
    ''
  );

  // Write dist/llms.txt
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'llms.txt'), masterLlmsLines.join('\n'), 'utf8');

  // Write dist/robots.txt
  const robotsTxt = `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
  fs.writeFileSync(path.join(distDir, 'robots.txt'), robotsTxt, 'utf8');

  // Write dist/sitemap.xml
  const xmlLines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
  ];
  for (const entry of sitemapUrls) {
    xmlLines.push(
      '  <url>',
      `    <loc>${escapeXml(entry.loc)}</loc>`,
      `    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`,
      `    <changefreq>${escapeXml(entry.changefreq)}</changefreq>`,
      `    <priority>${escapeXml(entry.priority)}</priority>`,
      '  </url>'
    );
  }
  xmlLines.push('</urlset>', '');
  fs.writeFileSync(path.join(distDir, 'sitemap.xml'), xmlLines.join('\n'), 'utf8');

  // Ensure dist/.well-known/ai-catalog.json exists
  const aiCatalogSrc = path.join(root, '.well-known', 'ai-catalog.json');
  const aiCatalogDest = path.join(distDir, '.well-known', 'ai-catalog.json');
  if (fs.existsSync(aiCatalogSrc)) {
    fs.mkdirSync(path.dirname(aiCatalogDest), { recursive: true });
    fs.copyFileSync(aiCatalogSrc, aiCatalogDest);
  }

  console.log(`✓ Generated sitemap.xml (${sitemapUrls.length} URLs), robots.txt, llms.txt (+ ${config.courses.length} course llms.txt), and .well-known/ai-catalog.json`);
  return { urlCount: sitemapUrls.length, totalTopics, totalBuilds };
}

if (require.main === module) {
  generateSitemapAndDiscovery();
}

module.exports = { generateSitemapAndDiscovery };

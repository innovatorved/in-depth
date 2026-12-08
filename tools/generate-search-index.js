#!/usr/bin/env node
/**
 * Unified Cross-Course Search Index Generator
 * Emits dist/shared/search-index.json covering all courses in courses.config.json.
 * Compatible with both portal/portal.js and shared/js/search.js.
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

function generateSearchIndex(options = {}) {
  const root = options.root || ROOT;
  const distDir = options.distDir || path.join(root, 'dist');
  const config = JSON.parse(fs.readFileSync(path.join(root, 'courses.config.json'), 'utf8'));

  const items = [];

  for (const course of config.courses) {
    const data = loadCourseData(root, course.id);
    const curriculum = data.CURRICULUM_DATA;
    const basePath = course.basePath || `/${course.id}`;

    if (curriculum && Array.isArray(curriculum.parts)) {
      for (const part of curriculum.parts) {
        const track = part.title || '';
        for (const mod of part.modules || []) {
          const moduleTitle = mod.title || '';
          const moduleNumber = String(mod.number || '');
          for (const unit of mod.units || []) {
            if (!unit || !unit.slug) continue;
            const tags = Array.isArray(unit.tags) ? unit.tags.filter(Boolean) : [];
            items.push({
              course: course.id,
              courseTitle: course.title,
              slug: unit.slug,
              title: unit.title || unit.slug,
              kind: unit.kind || 'topic',
              track,
              moduleTitle,
              moduleNumber,
              url: `${basePath}/topic/${unit.slug}/`,
              tags
            });
          }
        }
      }
    }

    const impls = data.IMPLEMENTATIONS_DATA || {};
    for (const [buildId, build] of Object.entries(impls)) {
      if (!buildId) continue;
      items.push({
        course: course.id,
        courseTitle: course.title,
        slug: buildId,
        title: (build && build.title) || buildId.replace(/-/g, ' '),
        kind: 'build-lab',
        track: 'Interactive Build Labs',
        moduleTitle: 'Interactive Build Lab',
        moduleNumber: '',
        url: `${basePath}/build/${buildId}/`,
        tags: Array.isArray(build && build.tags) ? build.tags : ['build', 'lab']
      });
    }
  }

  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    items
  };

  const outPath = path.join(distDir, 'shared', 'search-index.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload), 'utf8');

  const sizeKiB = (Buffer.byteLength(JSON.stringify(payload), 'utf8') / 1024).toFixed(1);
  console.log(`✓ Generated ${path.relative(root, outPath)} (${items.length} items, ${sizeKiB} KiB)`);
  return payload;
}

if (require.main === module) {
  generateSearchIndex();
}

module.exports = { generateSearchIndex };

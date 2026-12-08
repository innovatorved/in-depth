#!/usr/bin/env node
/**
 * Unified Multi-Course Content & Config Validator
 * Validates courses.config.json, Cloudflare _headers/_redirects/CNAME,
 * and all 4 courses' curriculum, content, questions, builds, and challenges.
 *
 * Usage: node tools/validate.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

const reset = '\x1b[0m';
const red = '\x1b[31m';
const green = '\x1b[32m';
const yellow = '\x1b[33m';

let errorCount = 0;
let warningCount = 0;

function reportError(msg) {
  console.error(`${red}  ✖ ${msg}${reset}`);
  errorCount++;
}

function reportWarning(msg) {
  console.log(`${yellow}  ⚠ ${msg}${reset}`);
  warningCount++;
}

function reportSuccess(msg) {
  console.log(`${green}✓ ${msg}${reset}`);
}

function validateRootConfigs() {
  const cfgPath = path.join(ROOT, 'courses.config.json');
  if (!fs.existsSync(cfgPath)) {
    reportError('courses.config.json not found');
    return null;
  }
  const config = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  if (!config.site || config.site.gaId !== 'G-SZ26BQZCQ7') {
    reportError(`courses.config.json site.gaId must be G-SZ26BQZCQ7 (got ${config.site?.gaId})`);
  }
  if (!Array.isArray(config.courses) || config.courses.length !== 4) {
    reportError(`Expected 4 courses in courses.config.json (got ${config.courses?.length})`);
  }

  // Validate CNAME
  const cnamePath = path.join(ROOT, 'CNAME');
  if (!fs.existsSync(cnamePath) || fs.readFileSync(cnamePath, 'utf8').trim() !== 'in-depth.vedgupta.in') {
    reportError('CNAME must contain in-depth.vedgupta.in');
  }

  // Validate _headers rule count (< 100) and required directives
  const headersPath = path.join(ROOT, '_headers');
  if (!fs.existsSync(headersPath)) {
    reportError('_headers not found');
  } else {
    const headersText = fs.readFileSync(headersPath, 'utf8');
    const ruleLines = headersText.split('\n').filter(l => l.startsWith('/'));
    if (ruleLines.length >= 100) {
      reportError(`_headers has ${ruleLines.length} path rules (must be < 100)`);
    }
    if (!headersText.includes("'wasm-unsafe-eval'")) {
      reportError("_headers CSP missing 'wasm-unsafe-eval'");
    }
    if (!headersText.includes('https://media.in-depth.vedgupta.in')) {
      reportError('_headers CSP missing https://media.in-depth.vedgupta.in');
    }
    if (!headersText.includes('/*.wasm')) {
      reportError('_headers missing /*.wasm MIME rule');
    }
    if (!headersText.includes('/preview-sw.js')) {
      reportError('_headers missing /preview-sw.js no-cache rule');
    }
  }

  // Validate _redirects rule count (< 100)
  const redirectsPath = path.join(ROOT, '_redirects');
  if (!fs.existsSync(redirectsPath)) {
    reportError('_redirects not found');
  } else {
    const redirectsText = fs.readFileSync(redirectsPath, 'utf8');
    const rules = redirectsText.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
    if (rules.length >= 100) {
      reportError(`_redirects has ${rules.length} rules (must be < 100)`);
    }
  }

  // Validate .well-known/ai-catalog.json
  const aiCatalogPath = path.join(ROOT, '.well-known', 'ai-catalog.json');
  if (!fs.existsSync(aiCatalogPath)) {
    reportError('.well-known/ai-catalog.json not found');
  } else {
    try {
      const cat = JSON.parse(fs.readFileSync(aiCatalogPath, 'utf8'));
      if (!cat.host || !String(cat.host.documentationUrl || '').startsWith('https://in-depth.vedgupta.in/')) {
        reportError('.well-known/ai-catalog.json host.documentationUrl must point to https://in-depth.vedgupta.in/');
      }
    } catch (e) {
      reportError(`.well-known/ai-catalog.json invalid JSON: ${e.message}`);
    }
  }

  if (errorCount === 0) {
    reportSuccess('Root configs (_headers, _redirects, CNAME, courses.config.json, ai-catalog.json) valid');
  }
  return config;
}

function validateCourse(course, globalSlugs) {
  const courseDir = path.join(ROOT, 'courses', course.id);
  const dataDir = path.join(courseDir, 'data');

  if (course.gaId && course.gaId !== 'G-SZ26BQZCQ7') {
    reportError(`[${course.id}] gaId must be G-SZ26BQZCQ7 (got ${course.gaId})`);
  }

  const ctx = {
    window: {
      CURRICULUM_DATA: null,
      MODULE_CONTENT: {},
      ARCHIVE_CONTENT: {},
      QUESTION_BANK: {},
      IMPLEMENTATIONS_DATA: {},
      CHALLENGES_DATA: [],
      GLOSSARY_DATA: []
    },
    console
  };
  ctx.window.window = ctx.window;

  const curriculumFile = path.join(dataDir, 'curriculum.js');
  if (!fs.existsSync(curriculumFile)) {
    reportError(`[${course.id}] Missing data/curriculum.js`);
    return { topics: 0, builds: 0, challenges: 0 };
  }

  try {
    vm.runInNewContext(fs.readFileSync(curriculumFile, 'utf8'), ctx);
  } catch (e) {
    reportError(`[${course.id}] Failed to evaluate curriculum.js: ${e.message}`);
    return { topics: 0, builds: 0, challenges: 0 };
  }

  const curriculum = ctx.window.CURRICULUM_DATA;
  if (!curriculum || !Array.isArray(curriculum.parts)) {
    reportError(`[${course.id}] Invalid CURRICULUM_DATA structure`);
    return { topics: 0, builds: 0, challenges: 0 };
  }

  // Load optional data files
  for (const rel of ['implementations_code.js', 'challenges.js', 'glossary.js', 'roadmap.js', 'srs-cards.js', 'projects.js']) {
    const abs = path.join(dataDir, rel);
    if (fs.existsSync(abs)) {
      try {
        vm.runInNewContext(fs.readFileSync(abs, 'utf8'), ctx);
      } catch (e) {
        reportError(`[${course.id}] Failed to evaluate data/${rel}: ${e.message}`);
      }
    }
  }

  // Load content, archive, questions
  for (const sub of ['content', 'archive', 'questions']) {
    const subDir = path.join(dataDir, sub);
    if (!fs.existsSync(subDir)) continue;
    for (const f of fs.readdirSync(subDir).filter(f => f.endsWith('.js')).sort()) {
      try {
        vm.runInNewContext(fs.readFileSync(path.join(subDir, f), 'utf8'), ctx);
      } catch (e) {
        reportError(`[${course.id}] Failed to evaluate data/${sub}/${f}: ${e.message}`);
      }
    }
  }

  const courseSlugs = new Set();
  const moduleIds = new Set();
  let topics = 0;

  for (const part of curriculum.parts) {
    for (const mod of part.modules || []) {
      if (!mod.id) {
        reportError(`[${course.id}] Module missing id in part ${part.title}`);
      } else if (moduleIds.has(mod.id)) {
        reportError(`[${course.id}] Duplicate module ID: ${mod.id}`);
      } else {
        moduleIds.add(mod.id);
      }

      for (const unit of mod.units || []) {
        topics++;
        if (!unit.slug) {
          reportError(`[${course.id}] Unit missing slug in module ${mod.id}`);
          continue;
        }
        if (!/^[a-z0-9-]+$/.test(unit.slug)) {
          reportError(`[${course.id}] Unit slug not kebab-case: ${unit.slug}`);
        }
        if (courseSlugs.has(unit.slug)) {
          reportError(`[${course.id}] Duplicate slug within course: ${unit.slug}`);
        } else {
          courseSlugs.add(unit.slug);
        }
        if (globalSlugs.has(unit.slug)) {
          reportWarning(`Slug '${unit.slug}' appears in both ${globalSlugs.get(unit.slug)} and ${course.id}`);
        } else {
          globalSlugs.set(unit.slug, course.id);
        }
        if (!unit.title || typeof unit.title !== 'string') {
          reportError(`[${course.id}] Unit missing title: ${unit.slug}`);
        }

        const hasContent = Boolean(
          ctx.window.MODULE_CONTENT[mod.id]?.[unit.slug] ||
          ctx.window.ARCHIVE_CONTENT[unit.slug]
        );
        if (!hasContent) {
          reportError(`[${course.id}] Unit '${unit.slug}' (module ${mod.id}) has no content in MODULE_CONTENT or ARCHIVE_CONTENT`);
        }
      }
    }
  }

  const builds = Object.keys(ctx.window.IMPLEMENTATIONS_DATA || {}).length;
  const challenges = Array.isArray(ctx.window.CHALLENGES_DATA) ? ctx.window.CHALLENGES_DATA.length : 0;
  reportSuccess(`[${course.id}] ${topics} topics, ${moduleIds.size} modules, ${builds} builds, ${challenges} challenges`);
  return { topics, builds, challenges };
}

function main() {
  console.log('Running unified In-Depth Engineering Series validation...\n');
  const config = validateRootConfigs();
  if (!config || !Array.isArray(config.courses)) {
    process.exit(1);
  }

  const globalSlugs = new Map();
  let totalTopics = 0;
  let totalBuilds = 0;
  let totalChallenges = 0;

  for (const course of config.courses) {
    const res = validateCourse(course, globalSlugs);
    totalTopics += res.topics;
    totalBuilds += res.builds;
    totalChallenges += res.challenges;
  }

  console.log(`\nSummary: ${totalTopics} topics, ${totalBuilds} builds, ${totalChallenges} challenges across ${config.courses.length} courses (${warningCount} warnings, ${errorCount} errors).`);
  if (errorCount > 0) {
    process.exit(1);
  }
  console.log(`${green}✓ All schema & config validations passed.${reset}`);
}

main();

#!/usr/bin/env node
/**
 * Unified Multi-Course Static Site Generator (SSG)
 * Loops over courses.config.json, injects inline window.COURSE before course-context.js,
 * storage.js, and init.js, loads feature-gated scripts (katex, sql, linux), prerenders
 * all 741 topics + all build labs + all hubs directly into dist/<course>/..., and
 * copies portal/* into dist/ root.
 *
 * Usage:
 *   node tools/generate-static.js [--course=<id>]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(str) {
  return escapeHtml(str);
}

function cleanText(str) {
  if (!str) return '';
  return String(str)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_{}[\]()#+!|~]/g, '')
    .replace(/\\([$#*_`])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeDescription(unit, course, moduleContent, archiveContent) {
  const rawText = moduleContent?.intuition ||
    archiveContent?.excerpt ||
    archiveContent?.summary ||
    unit.summary ||
    moduleContent?.notes ||
    archiveContent?.content ||
    '';

  let clean = cleanText(rawText);
  if (!clean || clean.length < 50) {
    clean = cleanText(`${unit.title}: in-depth ${course.shortTitle} guide covering first principles, tradeoffs, internals, and interactive exercises.`);
  }

  const maxLen = 158;
  const minLen = 140;

  if (clean.length > maxLen) {
    const sub = clean.slice(0, maxLen);
    const sentenceMatch = sub.match(/^(.*[.!?])\s+[A-Z0-9]/);
    if (sentenceMatch && sentenceMatch[1].length >= 120) {
      clean = sentenceMatch[1];
    } else {
      const lastSpace = sub.lastIndexOf(' ');
      if (lastSpace >= minLen - 15) {
        clean = sub.slice(0, lastSpace).replace(/[,;:\-\s.]+$/, '') + '.';
      } else {
        clean = sub.slice(0, maxLen - 1).replace(/[,;:\-\s.]+$/, '') + '.';
      }
    }
  }

  if (clean.length < 130) {
    const suffix = ` Learn ${course.shortTitle} concepts and tradeoffs in ${unit.title}.`;
    const combined = clean + suffix;
    if (combined.length > maxLen) {
      const sub = combined.slice(0, maxLen);
      const lastSpace = sub.lastIndexOf(' ');
      clean = (lastSpace >= minLen - 15 ? sub.slice(0, lastSpace) : sub.slice(0, maxLen - 1))
        .replace(/[,;:\-\s.]+$/, '') + '.';
    } else {
      clean = combined;
    }
  }

  return clean;
}

function makeBuildDescription(buildId, build, course) {
  const summary = cleanText(build.summary || '');
  const base = summary
    ? `${build.title}: ${summary}`
    : `Build ${build.title} from scratch in ${course.title} with interactive guided steps and automated verification.`;
  if (base.length <= 160) return base;
  return base.slice(0, 157).replace(/\s+\S*$/, '') + '...';
}

function brandMonogram(courseId) {
  switch (courseId) {
    case 'system-design': return 'SD';
    case 'dsa': return 'DS';
    case 'sql': return 'SQ';
    case 'cmdline': return 'SH';
    default: return 'ID';
  }
}

function resolveOgUrl(courseSrcDir, origin, basePath, candidates) {
  for (const name of candidates) {
    if (fs.existsSync(path.join(courseSrcDir, 'assets', 'og', name))) {
      return `${origin}${basePath}/assets/og/${name}`;
    }
  }
  return `${origin}${basePath}/assets/og/home.png`;
}

function renderStaticSidebar(curriculum, currentSlug, basePath, icons) {
  let html = '';
  for (const part of curriculum.parts || []) {
    html += `<div style="padding:${part.number > 1 ? '8px' : '4px'} 16px 4px;font-size:11px;font-weight:600;color:var(--fg-faint);text-transform:uppercase;letter-spacing:0.05em;">${escapeHtml(part.title)}</div>`;
    for (const mod of part.modules || []) {
      html += `<div class="module-group" data-module="${escapeAttr(mod.id)}">
        <div class="module-group__header">
          <span class="module-group__chevron">${icons.chevronDown}</span>
          <span class="module-group__number">${escapeHtml(mod.number)}</span>
          <span class="module-group__title">${escapeHtml(mod.title)}</span>
          <div class="module-group__progress"><div class="module-group__progress-fill" style="width:0%"></div></div>
        </div>
        <div class="module-group__units">`;

      for (const unit of mod.units || []) {
        const active = currentSlug === unit.slug;
        const statusClass = active ? 'active' : 'pending';
        const statusIcon = active ? icons.circle : icons.dot;
        html += `<a class="unit-item${active ? ' active' : ''}" data-slug="${escapeAttr(unit.slug)}" href="${basePath}/topic/${escapeAttr(unit.slug)}/">
          <span class="unit-item__status unit-item__status--${statusClass}">${statusIcon}</span>
          <span class="unit-item__title">${escapeHtml(unit.title)}</span>
        </a>`;
      }
      html += '</div></div>';
    }
  }
  return html;
}

function renderStaticBuildsSidebar(implementations, currentBuildId, basePath, icons) {
  const entries = Object.entries(implementations || {});
  let html = `<div style="padding:8px 16px 4px;font-size:11px;font-weight:600;color:var(--fg-faint);text-transform:uppercase;letter-spacing:0.05em;">Interactive Build Labs (${entries.length})</div>`;
  for (const [id, item] of entries) {
    const active = id === currentBuildId;
    const statusClass = active ? 'active' : 'pending';
    html += `<a class="unit-item${active ? ' active' : ''}" data-build="${escapeAttr(id)}" href="${basePath}/build/${escapeAttr(id)}/">
        <span class="unit-item__status unit-item__status--${statusClass}">${icons.code}</span>
        <span class="unit-item__title">${escapeHtml((item && item.title) || id.replace(/-/g, ' '))}</span>
      </a>`;
  }
  return html;
}

function buildDeferredScripts({ course, courseSrcDir, pageType, neededSimFile }) {
  const bp = course.basePath;
  const f = course.features || {};
  const scripts = [];

  const addIfExists = (relPath) => {
    if (fs.existsSync(path.join(courseSrcDir, relPath))) {
      scripts.push(`${bp}/${relPath}`);
    }
  };

  // 1. Course Data Scripts
  addIfExists('data/curriculum.js');
  addIfExists('data/roadmap.js');
  addIfExists('data/challenges.js');
  addIfExists('data/srs-cards.js');
  addIfExists('data/whiteboard-blueprints.js');
  if (pageType !== 'topic') {
    addIfExists('data/implementations_code.js');
    addIfExists('data/guided_labs.js');
  }
  addIfExists('data/topic_guided_labs.js');
  addIfExists('data/projects.js');
  addIfExists('data/glossary.js');
  if (f.sql) {
    addIfExists('data/datasets.js');
    addIfExists('data/pg_mastery_curriculum.js');
  }

  // 2. Feature-gated vendor bundles
  if (f.katex) {
    scripts.push('/shared/vendor/katex/katex.min.js');
    scripts.push('/shared/vendor/katex/auto-render.min.js');
  }
  if (f.sql) {
    scripts.push('/shared/vendor/cm6-sql.js');
  }

  // 3. Shared Core Engine Scripts
  scripts.push(
    '/shared/js/lazy.js',
    '/shared/js/analytics.js',
    '/shared/js/theme.js',
    '/shared/js/sidebar.js',
    '/shared/js/progress.js',
    '/shared/js/auth-sync.js',
    '/shared/js/srs.js',
    '/shared/js/search.js',
    '/shared/js/markdown.js',
    '/shared/js/diagrams.js',
    '/shared/js/audio-player.js',
    '/shared/js/exercises.js',
    '/shared/js/blueprint.js',
    '/shared/js/topic-codelab.js'
  );

  // 4. Per-course simulator scripts
  const simFiles = Array.isArray(course.simulators) ? course.simulators : [];
  if (pageType === 'topic') {
    if (neededSimFile) {
      if (neededSimFile !== 'js/simulators.js' && fs.existsSync(path.join(courseSrcDir, 'js/simulators.js'))) {
        scripts.push(`${bp}/js/simulators.js`);
      }
      scripts.push(`${bp}/${neededSimFile}`);
    }
  } else if (pageType !== 'build') {
    for (const sf of simFiles) {
      if (fs.existsSync(path.join(courseSrcDir, sf))) {
        scripts.push(`${bp}/${sf}`);
      }
    }
  }

  // 5. Feature-gated runtime plugins (before renderer & app)
  if (f.sql) {
    scripts.push(
      '/shared/js/plugins/sql-plugin/sql-engine.js',
      '/shared/js/plugins/sql-plugin/table-visualizer.js',
      '/shared/js/plugins/sql-plugin/pg-tutorials.js'
    );
  }
  if (f.linux) {
    scripts.push(
      '/shared/js/plugins/linux-plugin/linux-image.js',
      '/shared/js/plugins/linux-plugin/linux-lab.js'
    );
  }

  // 6. Shared View Modules + Per-Course Landing + Sandbox + Orchestrator
  const courseLandingPath = fs.existsSync(path.join(courseSrcDir, 'js/landing.js'))
    ? `${bp}/js/landing.js`
    : '/shared/js/landing.js';
  scripts.push(
    '/shared/js/renderer.js',
    courseLandingPath,
    '/shared/js/quiz.js',
    '/shared/js/roadmap.js',
    '/shared/js/challenges.js',
    '/shared/js/dashboard.js'
  );

  if (f.sql) {
    scripts.push('/shared/js/plugins/sql-plugin/sql-sandbox.js');
  } else if (f.linux) {
    scripts.push('/shared/js/plugins/linux-plugin/linux-sandbox.js');
  } else {
    scripts.push('/shared/js/sandbox.js');
  }

  scripts.push('/shared/js/app.js');

  return scripts
    .map(src => `  <script type="text/plain" data-defer src="${escapeAttr(src)}"></script>`)
    .join('\n');
}

function buildPageHtml({
  siteConfig,
  allCourses,
  course,
  courseSrcDir,
  title,
  desc,
  canonicalUrl,
  ogType,
  ogUrl,
  jsonLd,
  sidebarHtml,
  buildsTabActive,
  buildsCount,
  topicsCount,
  readerAttrs,
  readerHtml,
  bodyClass,
  htmlClass,
  pageType,
  neededSimFile
}) {
  const bp = course.basePath;
  const f = course.features || {};
  const courseObj = {
    id: course.id,
    slug: course.slug,
    title: course.title,
    shortTitle: course.shortTitle,
    basePath: bp,
    sharedPath: siteConfig.sharedPath || '/shared',
    mediaBase: siteConfig.mediaBase || 'https://media.in-depth.vedgupta.in',
    storagePrefix: `indepth:${course.id}:`,
    gaId: siteConfig.gaId || 'G-SZ26BQZCQ7',
    features: f,
    hubs: course.hubs || []
  };

  const extraCssLinks = [];
  if (f.katex) {
    extraCssLinks.push('  <link rel="stylesheet" href="/shared/vendor/katex/katex.min.css">');
  }
  for (const cssRel of course.extraCss || []) {
    if (fs.existsSync(path.join(courseSrcDir, cssRel))) {
      extraCssLinks.push(`  <link rel="stylesheet" href="${bp}/${cssRel}">`);
    }
  }

  // Extra topbar nav links for course-specific hubs
  const extraNavLinks = [];
  if (f.sql) {
    extraNavLinks.push(`        <a href="${bp}/postgres/" class="topbar__nav-link" data-nav="postgres">PG18 Lab</a>`);
  }
  if (f.linux) {
    extraNavLinks.push(`        <a href="${bp}/linux/" class="topbar__nav-link" data-nav="linux">Linux Terminal</a>`);
  }

  const familyLinks = allCourses.map(c => {
    const isCurrent = c.id === course.id;
    return `          <a href="${c.basePath}/" class="ds-footer__product${isCurrent ? ' is-current' : ''}">${escapeHtml(c.title)}</a>`;
  }).join('\n');

  const deferredScriptTags = buildDeferredScripts({ course, courseSrcDir, pageType, neededSimFile });
  const htmlClassAttr = htmlClass ? ` class="${escapeAttr(htmlClass)}"` : '';
  const bodyClassAttr = bodyClass ? ` class="${escapeAttr(bodyClass)}"` : '';

  return `<!DOCTYPE html>
<html lang="en" data-product="${escapeAttr(course.product || course.id)}" data-theme="light"${htmlClassAttr}>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeAttr(desc)}">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="#f7f7f5">

  <!-- Open Graph -->
  <meta property="og:type" content="${escapeAttr(ogType || 'website')}">
  <meta property="og:site_name" content="${escapeAttr(siteConfig.name)}">
  <meta property="og:title" content="${escapeAttr(title)}">
  <meta property="og:description" content="${escapeAttr(desc)}">
  <meta property="og:url" content="${escapeAttr(canonicalUrl)}">
  <meta property="og:image" content="${escapeAttr(ogUrl)}">

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeAttr(title)}">
  <meta name="twitter:description" content="${escapeAttr(desc)}">
  <meta name="twitter:image" content="${escapeAttr(ogUrl)}">

  <!-- Canonical -->
  <link rel="canonical" href="${escapeAttr(canonicalUrl)}">

  <link rel="icon" type="image/svg+xml" href="/favicon.svg">

  <link rel="preload" href="/shared/fonts/geist-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/shared/fonts/geist-mono-latin.woff2" as="font" type="font/woff2" crossorigin>

  <!-- Stylesheets -->
  <link rel="stylesheet" href="/shared/design-system/tokens.css">
  <link rel="stylesheet" href="/shared/design-system/components.css">
  <link rel="stylesheet" href="/shared/css/variables.css">
  <link rel="stylesheet" href="/shared/css/layout.css">
  <link rel="stylesheet" href="/shared/css/components.css">
  <link rel="stylesheet" href="/shared/css/content.css">
  <link rel="stylesheet" href="/shared/css/landing.css">
${extraCssLinks.join('\n')}

  <!-- Course Context (must execute before course-context.js, storage.js, and init.js) -->
  <script>window.COURSE = ${JSON.stringify(courseObj)};</script>
  <script src="/shared/js/course-context.js"></script>
  <script src="/shared/js/storage.js"></script>
  <script src="/shared/js/init.js"></script>
  <script src="${bp}/manifest.js"></script>

  <script type="application/ld+json">
${JSON.stringify(jsonLd, null, 2)}
  </script>
</head>
<body${bodyClassAttr}>
  <!-- Skip to content -->
  <a href="#main-content" class="skip-link">Skip to content</a>

  <!-- Top Bar -->
  <header class="topbar">
    <div class="topbar__left">
      <button type="button" class="topbar__btn topbar__hamburger topbar__menu-btn" id="hamburger-btn" aria-label="Toggle navigation" title="Toggle navigation">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
      </button>
      <a href="${bp}/" class="topbar__brand" data-nav="home">
        <span class="topbar__brand-icon">${escapeHtml(brandMonogram(course.id))}</span>
        <span class="topbar__brand-text">${escapeHtml(course.shortTitle)}</span>
        <span class="topbar__track-badge">In Depth</span>
      </a>
      <div id="course-switcher-slot"></div>
    </div>

    <div class="topbar__search">
      <button class="topbar__search-trigger" id="search-trigger" aria-label="Search topics">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        <span>Search ${topicsCount} topics &amp; labs…</span>
        <span class="topbar__search-kbd">⌘K</span>
      </button>
    </div>

    <div class="topbar__actions">
      <nav class="topbar__nav" aria-label="Primary">
        <a href="${bp}/roadmap/" class="topbar__nav-link" data-nav="roadmap">Roadmap</a>
        <a href="${bp}/challenges/" class="topbar__nav-link" data-nav="challenges">Challenges</a>
        <a href="${bp}/sandbox/" class="topbar__nav-link" data-nav="sandbox">Sandbox</a>
${extraNavLinks.join('\n')}
        <a href="${bp}/glossary/" class="topbar__nav-link" data-nav="glossary">Glossary</a>
      </nav>

      <a href="${bp}/dashboard/" class="topbar__progress-pill" id="progress-pill" data-nav="dashboard" title="Your learning progress" aria-label="Your learning progress">
        <svg class="topbar__progress-ring" viewBox="0 0 20 20">
          <circle class="track" cx="10" cy="10" r="8"/>
          <circle class="fill" cx="10" cy="10" r="8" stroke-dasharray="50.27" stroke-dashoffset="50.27" id="progress-ring-fill"/>
        </svg>
        <span id="progress-text">0%</span>
      </a>

      <div id="auth-slot" class="auth-slot"></div>

      <a href="${escapeAttr(siteConfig.repo || 'https://github.com/innovatorved/in-depth')}" target="_blank" rel="noopener noreferrer" class="topbar__btn topbar__btn--github" id="github-repo-btn" aria-label="GitHub Repository" title="GitHub Repository" data-repo-placement="topbar">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>
      </a>

      <button class="topbar__btn" id="theme-toggle" aria-label="Toggle theme" title="Toggle dark/light mode">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon-sun" style="display:none"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon-moon"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
      </button>
    </div>
  </header>

  <!-- Sidebar -->
  <aside class="sidebar" id="sidebar" aria-label="Course navigation">
    <div class="sidebar__tabs">
      <div role="tablist" aria-label="Sidebar sections" style="display:flex;align-items:center;gap:4px;">
        <button class="sidebar__tab${buildsTabActive ? '' : ' active'}" data-tab="curriculum" role="tab" aria-selected="${buildsTabActive ? 'false' : 'true'}">Curriculum</button>
        <button class="sidebar__tab${buildsTabActive ? ' active' : ''}" data-tab="builds" role="tab" aria-selected="${buildsTabActive ? 'true' : 'false'}">${buildsCount} Builds</button>
      </div>
      <button type="button" class="sidebar__collapse-panel-btn" id="sidebar-collapse-btn" title="Collapse sidebar" aria-label="Collapse sidebar" aria-expanded="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/></svg>
      </button>
    </div>
    <div class="sidebar__content" id="sidebar-content">
${sidebarHtml}
    </div>
  </aside>

  <div class="sidebar-backdrop" id="sidebar-backdrop"></div>

  <!-- Main Content -->
  <main class="main" id="main-content">
    <div class="main__content" id="reader"${readerAttrs ? ' ' + readerAttrs : ''}>
${readerHtml}
    </div>
    <footer class="ds-footer" aria-label="Site">
      <div class="ds-footer__inner">
        <div class="ds-footer__family">
          <span class="ds-footer__label">In Depth Learning Family</span>
          <a href="/" class="ds-footer__product">All Courses</a>
${familyLinks}
          <a href="https://code-lab.vedgupta.in/" class="ds-footer__product" target="_blank" rel="noopener">CodeLab IDE</a>
        </div>
        <div class="ds-footer__links">
          <a href="${bp}/sandbox/" data-nav="sandbox">Sandbox</a>
          <a href="${bp}/roadmap/" data-nav="roadmap">Roadmap</a>
          <a href="${bp}/challenges/" data-nav="challenges">Challenges</a>
          <a href="${bp}/glossary/" data-nav="glossary">Glossary</a>
          <a href="${bp}/projects/" data-nav="projects">Projects</a>
          <a href="${escapeAttr(siteConfig.repo || 'https://github.com/innovatorved/in-depth')}" target="_blank" rel="noopener">GitHub</a>
        </div>
        <div class="ds-footer__meta">
          <span>Free &amp; open-source engineering textbook by <a href="https://vedgupta.in" target="_blank" rel="noopener">Ved Gupta</a>. Code MIT · Content CC BY 4.0.</span>
        </div>
      </div>
    </footer>
  </main>

  <div class="ds-toast" id="ds-toast" role="status" aria-live="polite" hidden></div>

  <!-- Search Modal -->
  <div class="search-modal" id="search-modal" role="dialog" aria-label="Search topics" aria-modal="true">
    <div class="search-modal__backdrop" id="search-backdrop"></div>
    <div class="search-modal__dialog">
      <div class="search-modal__input-wrap">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        <input class="search-modal__input" id="search-input" type="text" aria-label="Search ${topicsCount} topics, simulators, and build labs" placeholder="Search ${topicsCount} topics, simulators, and build labs…" autocomplete="off" spellcheck="false">
      </div>
      <div class="search-modal__results" id="search-results"></div>
      <div class="search-modal__footer">
        <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
        <span><kbd>↵</kbd> Open</span>
        <span><kbd>Esc</kbd> Close</span>
      </div>
    </div>
  </div>

  <!-- Diagram Lightbox Modal -->
  <div class="diagram-lightbox" id="diagram-lightbox" role="dialog" aria-label="Architecture diagram viewer" aria-modal="true">
    <div class="diagram-lightbox__backdrop" id="diagram-lightbox-backdrop"></div>
    <div class="diagram-lightbox__dialog">
      <div class="diagram-lightbox__header">
        <div class="diagram-lightbox__title">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="3" width="18" height="18" rx="2"/>
            <path d="M3 9h18M9 21V9"/>
          </svg>
          <span>Diagram Viewer</span>
        </div>
        <div class="diagram-lightbox__actions">
          <button class="diagram-lightbox__btn" id="diagram-zoom-out" title="Zoom Out" aria-label="Zoom out">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </button>
          <button class="diagram-lightbox__btn diagram-lightbox__btn--text" id="diagram-zoom-reset" title="Reset Zoom" aria-label="Reset zoom">
            <span id="diagram-zoom-level">100%</span>
          </button>
          <button class="diagram-lightbox__btn" id="diagram-zoom-in" title="Zoom In" aria-label="Zoom in">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </button>
          <div class="diagram-lightbox__divider"></div>
          <button class="diagram-lightbox__btn diagram-lightbox__close" id="diagram-lightbox-close" title="Close (Esc)" aria-label="Close dialog">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>
      <div class="diagram-lightbox__body" id="diagram-lightbox-body">
        <div class="diagram-lightbox__stage" id="diagram-lightbox-stage"></div>
      </div>
      <div class="diagram-lightbox__footer">
        <span>Click and drag to pan • Scroll to zoom • Press <kbd>Esc</kbd> to close</span>
      </div>
    </div>
  </div>

  <!-- Deferred Data & App Scripts -->
${deferredScriptTags}

  <!-- App bootstrap & deferred script loader -->
  <script src="/shared/js/bootstrap.js"></script>
</body>
</html>
`;
}

function createCourseVm(root, distDir, siteConfig, course) {
  const courseSrcDir = path.join(root, 'courses', course.id);
  const context = {
    window: {
      COURSE: {
        id: course.id,
        slug: course.slug,
        title: course.title,
        shortTitle: course.shortTitle,
        basePath: course.basePath,
        sharedPath: siteConfig.sharedPath || '/shared',
        mediaBase: siteConfig.mediaBase || 'https://media.in-depth.vedgupta.in',
        storagePrefix: `indepth:${course.id}:`,
        gaId: siteConfig.gaId || 'G-SZ26BQZCQ7',
        features: course.features || {},
        hubs: course.hubs || []
      },
      MODULE_CONTENT: {},
      ARCHIVE_CONTENT: {},
      QUESTION_BANK: {},
      IMPLEMENTATIONS_DATA: {},
      GUIDED_LABS_DATA: {},
      TOPIC_GUIDED_LABS_DATA: {},
      GLOSSARY_DATA: [],
      CHALLENGES_DATA: [],
      WHITEBOARD_BLUEPRINTS: [],
      CURRICULUM_DATA: null,
      SIMULATORS: {},
      Progress: {
        isCompleted: () => false,
        getPercentage: () => 0,
        getStreak: () => ({ current: 0 }),
        getModuleProgress: () => ({ completed: 0, total: 0 }),
        getCompletedCount: () => 0,
        getLastVisited: () => null,
        getBuildProgress: () => ({ completedSteps: [], isComplete: false })
      }
    },
    document: {
      createElement: () => ({
        appendChild: () => {},
        setAttribute: () => {},
        classList: { add: () => {}, remove: () => {} },
        style: {}
      }),
      head: { appendChild: () => {} },
      body: { appendChild: () => {} },
      getElementById: () => null,
      querySelectorAll: () => [],
      querySelector: () => null,
      addEventListener: () => {},
      removeEventListener: () => {}
    },
    location: {
      origin: siteConfig.origin,
      pathname: `${course.basePath}/`,
      href: `${siteConfig.origin}${course.basePath}/`
    },
    console
  };
  context.window.window = context.window;
  context.window.document = context.document;
  context.window.location = context.location;
  context.window.addEventListener = () => {};
  context.window.removeEventListener = () => {};

  // Deterministic PRNG
  context.Math = Object.create(Math);
  let seedVal = 12345;
  context.Math.random = () => {
    seedVal = (seedVal * 9301 + 49297) % 233280;
    return seedVal / 233280;
  };
  context.setSeed = (slug) => {
    let s = 0;
    for (let i = 0; i < slug.length; i++) {
      s = ((s << 5) - s) + slug.charCodeAt(i);
      s |= 0;
    }
    seedVal = Math.abs(s) || 12345;
  };

  // Load course-context first so courseUrl/sharedUrl/mediaUrl are defined
  vm.runInNewContext(fs.readFileSync(path.join(root, 'shared/js/course-context.js'), 'utf8'), context);

  // Load manifest if already generated in dist/<course>/manifest.js
  const distManifest = path.join(distDir, course.id, 'manifest.js');
  if (fs.existsSync(distManifest)) {
    vm.runInNewContext(fs.readFileSync(distManifest, 'utf8'), context);
  }

  // Load course data files
  const dataFiles = [
    'data/curriculum.js',
    'data/implementations_code.js',
    'data/guided_labs.js',
    'data/topic_guided_labs.js',
    'data/challenges.js',
    'data/whiteboard-blueprints.js',
    'data/glossary.js',
    'data/projects.js',
    'data/roadmap.js'
  ];
  for (const rel of dataFiles) {
    const abs = path.join(courseSrcDir, rel);
    if (fs.existsSync(abs)) {
      vm.runInNewContext(fs.readFileSync(abs, 'utf8'), context);
    }
  }

  // Load per-module content, archive, and question banks
  for (const sub of ['data/content', 'data/archive', 'data/questions']) {
    const abs = path.join(courseSrcDir, sub);
    if (!fs.existsSync(abs)) continue;
    for (const f of fs.readdirSync(abs).filter(f => f.endsWith('.js')).sort()) {
      vm.runInNewContext(fs.readFileSync(path.join(abs, f), 'utf8'), context);
    }
  }

  // Load simulators and record slug -> simulator file map
  const slugToSimFile = {};
  for (const sFile of course.simulators || []) {
    const abs = path.join(courseSrcDir, sFile);
    if (!fs.existsSync(abs)) continue;
    const beforeKeys = new Set(Object.keys(context.window.SIMULATORS));
    vm.runInNewContext(fs.readFileSync(abs, 'utf8'), context);
    for (const simKey of Object.keys(context.window.SIMULATORS)) {
      if (beforeKeys.has(simKey)) continue;
      const sim = context.window.SIMULATORS[simKey];
      if (sim && Array.isArray(sim.slugs)) {
        for (const slug of sim.slugs) {
          slugToSimFile[slug] = sFile;
        }
      }
    }
  }

  // Load shared rendering engines + per-course landing page module
  const sharedRenderScripts = [
    'shared/js/markdown.js',
    'shared/js/diagrams.js',
    'shared/js/audio-player.js',
    'shared/js/exercises.js',
    'shared/js/quiz.js',
    'shared/js/renderer.js'
  ];
  for (const rel of sharedRenderScripts) {
    const abs = path.join(root, rel);
    if (fs.existsSync(abs)) {
      vm.runInNewContext(fs.readFileSync(abs, 'utf8'), context);
    }
  }
  const courseLandingAbs = path.join(courseSrcDir, 'js/landing.js');
  const landingAbs = fs.existsSync(courseLandingAbs)
    ? courseLandingAbs
    : path.join(root, 'shared/js/landing.js');
  if (fs.existsSync(landingAbs)) {
    vm.runInNewContext(fs.readFileSync(landingAbs, 'utf8'), context);
  }

  return { context, slugToSimFile };
}

function getHubDefinitions(course, glossaryHtml) {
  const short = course.shortTitle;
  const full = course.title;
  const defs = [
    {
      routeDir: 'roadmap',
      title: `Interactive ${short} Roadmap | ${full}`,
      desc: `Visual prerequisite dependency graph, curated career learning tracks, and full module explorer for ${full}.`,
      ogCandidates: ['roadmap.png', 'home.png'],
      h1: `Interactive ${short} Roadmap`
    },
    {
      routeDir: 'challenges',
      title: `Interactive ${short} Challenges | ${full}`,
      desc: `Hands-on troubleshooting scenarios, diagnostics, and interactive engineering challenges in ${full}.`,
      ogCandidates: ['challenges.png', 'home.png'],
      h1: `Interactive ${short} Challenges`
    },
    {
      routeDir: 'sandbox',
      title: `Interactive ${short} Sandbox | ${full}`,
      desc: `Browser-native interactive sandbox and workbench for ${full}.`,
      ogCandidates: ['sandbox.png', 'home.png'],
      h1: `Interactive ${short} Sandbox`
    },
    {
      routeDir: 'dashboard',
      title: `Learner Study Hub & SRS Flashcards | ${full}`,
      desc: `Track completed modules, review spaced-repetition flashcards, and export or import progress in ${full}.`,
      ogCandidates: ['dashboard.png', 'home.png'],
      h1: `Learner Study Hub & SRS Flashcards`
    },
    {
      routeDir: 'glossary',
      title: `${short} Glossary & Reference | ${full}`,
      desc: `Concise first-principles engineering definitions and terminology reference for ${full}.`,
      ogCandidates: ['glossary.png', 'home.png'],
      h1: `${short} Glossary`,
      bodyHtml: glossaryHtml
    },
    {
      routeDir: 'projects',
      title: `Interactive Build Labs & Projects | ${full}`,
      desc: `From-scratch engineering build labs with guided steps and automated verification in ${full}.`,
      ogCandidates: ['projects.png', 'home.png'],
      h1: `${short} Build Labs & Projects`
    }
  ];

  if (course.features?.sql) {
    defs.push({
      routeDir: 'postgres',
      title: `PostgreSQL 18 Interactive Lab & Mastery Hub | ${full}`,
      desc: `Run real PostgreSQL 18 in WebAssembly with pg_trgm, ltree, pageinspect, and guided internals labs.`,
      ogCandidates: ['postgres.png', 'sandbox.png', 'home.png'],
      h1: 'PostgreSQL 18 Interactive Lab'
    });
  }
  if (course.features?.linux) {
    defs.push({
      routeDir: 'linux',
      title: `Interactive Browser Linux Terminal | ${full}`,
      desc: `Boot a real Alpine Linux kernel in WebAssembly with bash, GNU coreutils, grep, awk, git, vim, tmux, and strace.`,
      ogCandidates: ['linux.png', 'sandbox.png', 'home.png'],
      h1: 'Interactive Linux Terminal'
    });
  }

  return defs;
}

function generateCourseStatic(root, distDir, siteConfig, allCourses, courseEntry) {
  const courseSrcDir = path.join(root, 'courses', courseEntry.id);
  const courseJsonPath = path.join(courseSrcDir, 'course.json');
  const courseDetails = fs.existsSync(courseJsonPath)
    ? JSON.parse(fs.readFileSync(courseJsonPath, 'utf8'))
    : {};
  const course = { ...courseEntry, ...courseDetails };
  const origin = siteConfig.origin.replace(/\/+$/, '');
  const bp = course.basePath;

  const { context, slugToSimFile } = createCourseVm(root, distDir, siteConfig, course);
  const curriculum = context.window.CURRICULUM_DATA;
  if (!curriculum || !Array.isArray(curriculum.parts)) {
    throw new Error(`[${course.id}] Failed to load CURRICULUM_DATA`);
  }

  const units = [];
  for (const part of curriculum.parts) {
    for (const mod of part.modules || []) {
      for (const unit of mod.units || []) {
        units.push({ unit, mod, part });
      }
    }
  }

  const implementations = context.window.IMPLEMENTATIONS_DATA || {};
  const buildEntries = Object.entries(implementations);
  const challengesData = Array.isArray(context.window.CHALLENGES_DATA) ? context.window.CHALLENGES_DATA : [];
  const totalSims = Object.keys(context.window.SIMULATORS || {}).length;

  context.window.SITE_COUNTS = context.window.SITE_COUNTS || {
    topics: units.length,
    simulators: totalSims,
    builds: buildEntries.length,
    challenges: challengesData.length,
    videos: 0,
    questions: 0
  };

  const icons = context.window.Renderer?.icons || {
    chevronDown: '',
    circle: '',
    dot: '',
    code: ''
  };

  const courseDistDir = path.join(distDir, course.id);
  fs.mkdirSync(courseDistDir, { recursive: true });

  // 1. Course Landing Page: dist/<course>/index.html
  const homeSidebarHtml = renderStaticSidebar(curriculum, null, bp, icons);
  const landingHtml = context.window.Landing && typeof context.window.Landing.render === 'function'
    ? context.window.Landing.render().replace('<div class="landing">', '<div class="landing landing-shell">')
    : '';
  const homeOgUrl = resolveOgUrl(courseSrcDir, origin, bp, ['home.png']);
  const homeJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${origin}${bp}/#website`,
        'url': `${origin}${bp}/`,
        'name': course.title,
        'description': course.tagline,
        'author': { '@type': 'Person', 'name': siteConfig.author || 'Ved Gupta', 'url': 'https://vedgupta.in' }
      },
      {
        '@type': 'Course',
        '@id': `${origin}${bp}/#course`,
        'name': course.title,
        'description': course.tagline,
        'provider': { '@type': 'Organization', 'name': siteConfig.name, 'url': origin }
      }
    ]
  };

  const homePage = buildPageHtml({
    siteConfig,
    allCourses,
    course,
    courseSrcDir,
    title: course.title,
    desc: course.tagline,
    canonicalUrl: `${origin}${bp}/`,
    ogType: 'website',
    ogUrl: homeOgUrl,
    jsonLd: homeJsonLd,
    sidebarHtml: homeSidebarHtml,
    buildsTabActive: false,
    buildsCount: buildEntries.length,
    topicsCount: units.length,
    readerAttrs: '',
    readerHtml: `<!-- landing:start -->\n${landingHtml}\n<!-- landing:end -->`,
    bodyClass: 'view-landing',
    htmlClass: '',
    pageType: 'home',
    neededSimFile: null
  });
  fs.writeFileSync(path.join(courseDistDir, 'index.html'), homePage, 'utf8');

  // 2. Topic Pages: dist/<course>/topic/<slug>/index.html
  for (const { unit, mod } of units) {
    const slug = unit.slug;
    const modContent = context.window.MODULE_CONTENT[mod.id]?.[slug];
    const archiveContent = context.window.ARCHIVE_CONTENT[slug];

    // Precompute word count & estimated narration duration
    const rawContent = archiveContent?.content || modContent?.content || '';
    const cleanProse = rawContent.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const actualWords = cleanProse ? cleanProse.split(/\s+/).length : (unit.archive?.wordCount || 600);
    if (!unit.archive) unit.archive = {};
    unit.archive.wordCount = actualWords;

    if (!unit.audioDuration || unit.audioDuration === '--:--') {
      const estSecs = Math.max(60, Math.round(actualWords / 2.5));
      const m = Math.floor(estSecs / 60);
      const s = estSecs % 60;
      const dur = `${m}:${s < 10 ? '0' : ''}${s}`;
      unit.archive.audioDuration = dur;
      unit.audioDuration = dur;
    }

    context.setSeed(slug);
    const desc = makeDescription(unit, course, modContent, archiveContent);
    const title = `${unit.title} - ${course.title}`;
    const canonicalUrl = `${origin}${bp}/topic/${slug}/`;
    const topicOgUrl = resolveOgUrl(courseSrcDir, origin, bp, [`topic-${slug}.png`, `${slug}.png`, 'home.png']);
    const lessonHtml = context.window.Renderer.renderLesson(slug);
    const sidebarHtml = renderStaticSidebar(curriculum, slug, bp, icons);

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      'headline': unit.title,
      'description': desc,
      'image': topicOgUrl,
      'url': canonicalUrl,
      'author': { '@type': 'Person', 'name': siteConfig.author || 'Ved Gupta', 'url': 'https://vedgupta.in' },
      'publisher': { '@type': 'Organization', 'name': course.title, 'url': `${origin}${bp}` }
    };

    const page = buildPageHtml({
      siteConfig,
      allCourses,
      course,
      courseSrcDir,
      title,
      desc,
      canonicalUrl,
      ogType: 'article',
      ogUrl: topicOgUrl,
      jsonLd,
      sidebarHtml,
      buildsTabActive: false,
      buildsCount: buildEntries.length,
      topicsCount: units.length,
      readerAttrs: `data-prerendered="${escapeAttr(slug)}"`,
      readerHtml: lessonHtml,
      bodyClass: '',
      htmlClass: 'no-shell',
      pageType: 'topic',
      neededSimFile: slugToSimFile[slug] || null
    });

    const outDir = path.join(courseDistDir, 'topic', slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), page, 'utf8');
  }

  // 3. Build Lab Pages: dist/<course>/build/<buildId>/index.html
  for (const [buildId, build] of buildEntries) {
    const desc = makeBuildDescription(buildId, build, course);
    const title = `${build.title} - Interactive Build Lab | ${course.title}`;
    const canonicalUrl = `${origin}${bp}/build/${buildId}/`;
    const buildOgUrl = resolveOgUrl(courseSrcDir, origin, bp, [`build-${buildId}.png`, `${buildId}.png`, 'home.png']);
    const buildHtml = context.window.Renderer.renderBuild(buildId);
    const buildsSidebarHtml = renderStaticBuildsSidebar(implementations, buildId, bp, icons);

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      'headline': `${build.title} - Interactive Build Lab`,
      'description': desc,
      'image': buildOgUrl,
      'url': canonicalUrl,
      'author': { '@type': 'Person', 'name': siteConfig.author || 'Ved Gupta', 'url': 'https://vedgupta.in' },
      'publisher': { '@type': 'Organization', 'name': course.title, 'url': `${origin}${bp}` }
    };

    const page = buildPageHtml({
      siteConfig,
      allCourses,
      course,
      courseSrcDir,
      title,
      desc,
      canonicalUrl,
      ogType: 'article',
      ogUrl: buildOgUrl,
      jsonLd,
      sidebarHtml: buildsSidebarHtml,
      buildsTabActive: true,
      buildsCount: buildEntries.length,
      topicsCount: units.length,
      readerAttrs: `data-prerendered-build="${escapeAttr(buildId)}"`,
      readerHtml: buildHtml,
      bodyClass: '',
      htmlClass: 'no-shell',
      pageType: 'build',
      neededSimFile: null
    });

    const outDir = path.join(courseDistDir, 'build', buildId);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), page, 'utf8');
  }

  // 4. Hub Pages + Individual Challenge Pages
  const glossaryHtml = context.window.Renderer && typeof context.window.Renderer.renderGlossary === 'function'
    ? context.window.Renderer.renderGlossary()
    : '';
  const hubDefs = getHubDefinitions(course, glossaryHtml);

  function writeHubPage({ routeDir, title, desc, ogCandidates, h1, bodyHtml, schemaType = 'CollectionPage' }) {
    const canonicalUrl = `${origin}${bp}/${routeDir}/`;
    const ogUrl = resolveOgUrl(courseSrcDir, origin, bp, ogCandidates || ['home.png']);
    const innerHtml = bodyHtml || `<div class="view-canvas" data-ssg-hub="${escapeAttr(routeDir)}" style="min-height:120vh;"><div class="view-header"><h1 class="ds-lesson-hero__title lesson-header__title">${escapeHtml(h1)}</h1><p class="view-subtitle">${escapeHtml(desc)}</p></div></div>`;
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': schemaType,
      'name': title,
      'description': desc,
      'image': ogUrl,
      'url': canonicalUrl,
      'author': { '@type': 'Person', 'name': siteConfig.author || 'Ved Gupta', 'url': 'https://vedgupta.in' }
    };

    const page = buildPageHtml({
      siteConfig,
      allCourses,
      course,
      courseSrcDir,
      title,
      desc,
      canonicalUrl,
      ogType: 'website',
      ogUrl,
      jsonLd,
      sidebarHtml: homeSidebarHtml,
      buildsTabActive: false,
      buildsCount: buildEntries.length,
      topicsCount: units.length,
      readerAttrs: '',
      readerHtml: innerHtml,
      bodyClass: routeDir === 'glossary' ? '' : 'view-ecosystem',
      htmlClass: 'no-shell',
      pageType: 'hub',
      neededSimFile: null
    });

    const outDir = path.join(courseDistDir, ...routeDir.split('/'));
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), page, 'utf8');
  }

  for (const hub of hubDefs) {
    writeHubPage(hub);
  }

  let challengeCount = 0;
  for (const ch of challengesData) {
    if (!ch || !ch.id) continue;
    const rawDesc = cleanText(`${ch.title}: ${ch.summary || ch.subtitle || ch.incidentSummary || `Interactive troubleshooting challenge in ${course.title}.`}`);
    const desc = rawDesc.length > 158 ? rawDesc.slice(0, 155).replace(/\s+\S*$/, '') + '...' : rawDesc;
    writeHubPage({
      routeDir: `challenges/${ch.id}`,
      title: `${ch.title} - Challenge | ${course.title}`,
      desc,
      ogCandidates: [`challenge-${ch.id}.png`, 'challenges.png', 'home.png'],
      h1: ch.title,
      schemaType: 'TechArticle'
    });
    challengeCount++;
  }

  // Also emit /<course>/build/ index landing into first build if builds exist
  if (buildEntries.length > 0) {
    const firstBuildId = buildEntries[0][0];
    const firstBuildHtmlPath = path.join(courseDistDir, 'build', firstBuildId, 'index.html');
    if (fs.existsSync(firstBuildHtmlPath)) {
      fs.copyFileSync(firstBuildHtmlPath, path.join(courseDistDir, 'build', 'index.html'));
    }
  }

  console.log(`✓ [${course.id}] Prerendered: 1 home, ${units.length} topics, ${buildEntries.length} builds, ${hubDefs.length} hubs, ${challengeCount} challenges`);
  return { topics: units.length, builds: buildEntries.length, hubs: hubDefs.length, challenges: challengeCount };
}

function generateStatic(options = {}) {
  const root = options.root || ROOT;
  const distDir = options.distDir || path.join(root, 'dist');
  const courseArg = options.courseFilter || (process.argv.find(a => a.startsWith('--course=')) || '').split('=')[1] || null;

  const config = JSON.parse(fs.readFileSync(path.join(root, 'courses.config.json'), 'utf8'));
  const coursesToBuild = courseArg
    ? config.courses.filter(c => c.id === courseArg)
    : config.courses;

  if (coursesToBuild.length === 0) {
    throw new Error(`No matching course found for --course=${courseArg}`);
  }

  fs.mkdirSync(distDir, { recursive: true });

  // Copy portal/* to dist/ root
  const portalDir = path.join(root, 'portal');
  if (fs.existsSync(portalDir)) {
    fs.cpSync(portalDir, distDir, { recursive: true });
    console.log('✓ Copied portal/* into dist/ root');
  }

  // Ensure portal OG image exists at dist/assets/og/home.png
  const portalOgDest = path.join(distDir, 'assets', 'og', 'home.png');
  if (!fs.existsSync(portalOgDest)) {
    const fallbackOg = path.join(root, 'courses', 'system-design', 'assets', 'og', 'home.png');
    if (fs.existsSync(fallbackOg)) {
      fs.mkdirSync(path.dirname(portalOgDest), { recursive: true });
      fs.copyFileSync(fallbackOg, portalOgDest);
    }
  }

  const totals = { topics: 0, builds: 0, hubs: 0, challenges: 0 };
  for (const course of coursesToBuild) {
    const stats = generateCourseStatic(root, distDir, config.site, config.courses, course);
    totals.topics += stats.topics;
    totals.builds += stats.builds;
    totals.hubs += stats.hubs;
    totals.challenges += stats.challenges;
  }

  console.log(`✓ SSG Complete: ${totals.topics} topics, ${totals.builds} builds, ${totals.hubs} hubs, ${totals.challenges} challenges across ${coursesToBuild.length} course(s)`);
  return totals;
}

if (require.main === module) {
  generateStatic();
}

module.exports = { generateStatic };

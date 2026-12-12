/* ═══════════════════════════════════════════════════════════════════════════
   In-Depth Engineering Series - Unified Portal Runtime
   Zero dependencies · Theme · Progress Hydration · Cmd+K Search ·
   Export/Import Progress (Unified + Legacy) · Smart 404 Matcher
   ═══════════════════════════════════════════════════════════════════════════ */

(() => {
  'use strict';

  const COURSES = [
    { id: 'system-design', shortTitle: 'System Design', title: 'System Design In Depth', basePath: '/system-design', total: 201 },
    { id: 'dsa', shortTitle: 'DSA', title: 'DSA In Depth', basePath: '/dsa', total: 180 },
    { id: 'sql', shortTitle: 'SQL', title: 'SQL & Database Internals', basePath: '/sql', total: 180 },
    { id: 'cmdline', shortTitle: 'Command Line', title: 'Command Line In Depth', basePath: '/cmdline', total: 180 }
  ];

  const COURSE_MAP = Object.fromEntries(COURSES.map((c) => [c.id, c]));
  const TOTAL_TOPICS = COURSES.reduce((sum, c) => sum + c.total, 0);
  const SEARCH_INDEX_URL = '/shared/search-index.json';

  // ── Utilities ───────────────────────────────────────────────────────────

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeGetStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function safeSetStorage(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  function safeParseJson(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function humanizeSlug(slug) {
    return String(slug || '')
      .replace(/^\/+|\/+$/g, '')
      .split(/[-_]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }

  function formatRelativeTime(ts) {
    const num = typeof ts === 'number' ? ts : Date.parse(ts);
    if (!Number.isFinite(num)) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - num) / 1000));
    if (diffSec < 60) return 'just now';
    if (diffSec < 3600) return Math.floor(diffSec / 60) + 'm ago';
    if (diffSec < 86400) return Math.floor(diffSec / 3600) + 'h ago';
    const days = Math.floor(diffSec / 86400);
    if (days < 30) return days + 'd ago';
    return new Date(num).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  let toastTimer = null;
  function showToast(message) {
    const el = document.getElementById('portal-toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('is-visible');
    }, 2800);
  }

  // ── Theme Toggle ────────────────────────────────────────────────────────

  function initThemeToggle() {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;

    const syncAria = (theme) => {
      btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
    };

    syncAria(document.documentElement.dataset.theme || 'light');

    btn.addEventListener('click', () => {
      const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
      const next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      safeSetStorage('indepth:theme', next);
      const tc = document.querySelector('meta[name="theme-color"]');
      if (tc) tc.setAttribute('content', next === 'dark' ? '#0f0f10' : '#f7f7f5');
      syncAria(next);
    });
  }

  // ── Progress Schema Helpers ─────────────────────────────────────────────

  function defaultProgressState() {
    return {
      version: 2,
      completed: [],
      lastVisited: null,
      startedAt: null,
      timeOnUnit: {},
      quiz: {},
      srs: {},
      streak: { current: 0, longest: 0, lastActiveDay: null },
      notes: {},
      bookmarks: [],
      builds: {},
      xp: 0
    };
  }

  function sanitizeProgressState(raw) {
    const clean = defaultProgressState();
    if (Array.isArray(raw)) {
      clean.completed = [...new Set(raw.filter((s) => typeof s === 'string' && s.trim()))];
      return clean;
    }
    if (!raw || typeof raw !== 'object') return clean;

    if (Array.isArray(raw.completed)) {
      clean.completed = [...new Set(raw.completed.filter((s) => typeof s === 'string' && s.trim()))];
    }
    if (typeof raw.lastVisited === 'string' && raw.lastVisited.trim()) {
      clean.lastVisited = raw.lastVisited.trim();
    }
    if (typeof raw.startedAt === 'string' && raw.startedAt.trim()) {
      clean.startedAt = raw.startedAt.trim();
    }
    if (typeof raw.xp === 'number' && Number.isFinite(raw.xp) && raw.xp >= 0) {
      clean.xp = Math.round(raw.xp);
    }
    if (raw.timeOnUnit && typeof raw.timeOnUnit === 'object' && !Array.isArray(raw.timeOnUnit)) {
      for (const [k, v] of Object.entries(raw.timeOnUnit)) {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) clean.timeOnUnit[k] = v;
      }
    }
    if (raw.quiz && typeof raw.quiz === 'object' && !Array.isArray(raw.quiz)) {
      for (const [k, v] of Object.entries(raw.quiz)) {
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          clean.quiz[k] = {
            attempts: typeof v.attempts === 'number' && v.attempts >= 0 ? v.attempts : 0,
            correct: Boolean(v.correct),
            lastAt: typeof v.lastAt === 'string' ? v.lastAt : null
          };
        }
      }
    }
    if (raw.srs && typeof raw.srs === 'object' && !Array.isArray(raw.srs)) {
      for (const [k, v] of Object.entries(raw.srs)) {
        if (v && typeof v === 'object' && !Array.isArray(v)) clean.srs[k] = v;
      }
    }
    if (raw.streak && typeof raw.streak === 'object' && !Array.isArray(raw.streak)) {
      clean.streak = {
        current: typeof raw.streak.current === 'number' && raw.streak.current >= 0 ? raw.streak.current : 0,
        longest: typeof raw.streak.longest === 'number' && raw.streak.longest >= 0 ? raw.streak.longest : 0,
        lastActiveDay: typeof raw.streak.lastActiveDay === 'string' ? raw.streak.lastActiveDay : null
      };
    }
    if (raw.notes && typeof raw.notes === 'object' && !Array.isArray(raw.notes)) {
      for (const [k, v] of Object.entries(raw.notes)) {
        if (typeof v === 'string') clean.notes[k] = v;
      }
    }
    if (Array.isArray(raw.bookmarks)) {
      clean.bookmarks = [...new Set(raw.bookmarks.filter((s) => typeof s === 'string' && s.trim()))];
    }
    if (raw.builds && typeof raw.builds === 'object' && !Array.isArray(raw.builds)) {
      for (const [k, v] of Object.entries(raw.builds)) {
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          clean.builds[k] = {
            completedSteps: Array.isArray(v.completedSteps) ? v.completedSteps : [],
            completed: Boolean(v.completed),
            updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : null
          };
        }
      }
    }

    return clean;
  }

  function mergeProgressStates(existing, incoming) {
    const a = sanitizeProgressState(existing);
    const b = sanitizeProgressState(incoming);
    return {
      version: 2,
      completed: [...new Set([...a.completed, ...b.completed])],
      lastVisited: b.lastVisited || a.lastVisited,
      startedAt: a.startedAt && b.startedAt
        ? (a.startedAt < b.startedAt ? a.startedAt : b.startedAt)
        : (a.startedAt || b.startedAt),
      timeOnUnit: { ...a.timeOnUnit, ...b.timeOnUnit },
      quiz: { ...a.quiz, ...b.quiz },
      srs: { ...a.srs, ...b.srs },
      streak: {
        current: Math.max(a.streak.current, b.streak.current),
        longest: Math.max(a.streak.longest, b.streak.longest),
        lastActiveDay: [a.streak.lastActiveDay, b.streak.lastActiveDay].filter(Boolean).sort().pop() || null
      },
      notes: { ...a.notes, ...b.notes },
      bookmarks: [...new Set([...a.bookmarks, ...b.bookmarks])],
      builds: { ...a.builds, ...b.builds },
      xp: Math.max(a.xp, b.xp)
    };
  }

  function readCourseProgress(courseId) {
    const raw = safeGetStorage(`indepth:${courseId}:progress-v2`);
    if (!raw) return null;
    const parsed = safeParseJson(raw);
    return parsed ? sanitizeProgressState(parsed) : null;
  }

  function writeCourseProgress(courseId, state) {
    return safeSetStorage(`indepth:${courseId}:progress-v2`, JSON.stringify(sanitizeProgressState(state)));
  }

  // ── Hydrate Course Progress & Resume Banner ─────────────────────────────

  function hydrateProgressUI() {
    let totalCompleted = 0;
    let activeCourses = 0;
    let totalXp = 0;
    let fallbackResume = null;

    for (const course of COURSES) {
      const state = readCourseProgress(course.id);
      const completedCount = state ? Math.min(state.completed.length, course.total) : 0;
      const pct = Math.min(100, Math.round((completedCount / course.total) * 100));

      totalCompleted += completedCount;
      if (state && (completedCount > 0 || state.lastVisited)) {
        activeCourses += 1;
        totalXp += state.xp || 0;
        if (!fallbackResume && state.lastVisited) {
          fallbackResume = {
            course: course.id,
            slug: state.lastVisited,
            title: humanizeSlug(state.lastVisited),
            ts: state.streak?.lastActiveDay || null
          };
        }
      }

      const textEl = document.querySelector(`[data-course-progress-text="${course.id}"]`);
      const pctEl = document.querySelector(`[data-course-progress-pct="${course.id}"]`);
      const barEl = document.querySelector(`[data-course-progressbar="${course.id}"]`);
      const fillEl = document.querySelector(`[data-course-progress-fill="${course.id}"]`);
      const ctaEl = document.querySelector(`[data-course-cta="${course.id}"]`);

      if (textEl) textEl.textContent = `${completedCount} / ${course.total} topics completed`;
      if (pctEl) pctEl.textContent = `${pct}%`;
      if (barEl) barEl.setAttribute('aria-valuenow', String(completedCount));
      if (fillEl) fillEl.style.width = `${pct}%`;

      if (ctaEl) {
        if (state && state.lastVisited) {
          ctaEl.textContent = 'Continue →';
          ctaEl.setAttribute('href', `${course.basePath}/topic/${encodeURIComponent(state.lastVisited)}/`);
        } else if (completedCount > 0) {
          ctaEl.textContent = 'Continue →';
          ctaEl.setAttribute('href', `${course.basePath}/`);
        } else {
          ctaEl.textContent = 'Start →';
          ctaEl.setAttribute('href', `${course.basePath}/`);
        }
      }
    }

    const totalPct = Math.min(100, Math.round((totalCompleted / TOTAL_TOPICS) * 100));
    const totalCountEl = document.getElementById('total-completed-count');
    const totalPctEl = document.getElementById('total-completed-pct');
    const totalBarEl = document.getElementById('total-progressbar');
    const totalFillEl = document.getElementById('total-progress-fill');
    const totalExtraEl = document.getElementById('total-extra-meta');

    if (totalCountEl) totalCountEl.textContent = String(totalCompleted);
    if (totalPctEl) totalPctEl.textContent = `${totalPct}%`;
    if (totalBarEl) totalBarEl.setAttribute('aria-valuenow', String(totalCompleted));
    if (totalFillEl) totalFillEl.style.width = `${totalPct}%`;
    if (totalExtraEl) {
      const parts = [];
      if (activeCourses > 0) parts.push(`${activeCourses}/4 active`);
      if (totalXp > 0) parts.push(`${totalXp.toLocaleString()} XP`);
      totalExtraEl.textContent = parts.length ? ` · ${parts.join(' · ')}` : '';
    }

    hydrateResumeBanner(fallbackResume);
  }

  function hydrateResumeBanner(fallbackResume) {
    const banner = document.getElementById('resume-banner');
    if (!banner) return;

    const raw = safeParseJson(safeGetStorage('indepth:last-active'));
    let active = null;

    if (raw && typeof raw === 'object' && COURSE_MAP[raw.course]) {
      active = {
        course: raw.course,
        slug: typeof raw.slug === 'string' ? raw.slug.trim() : '',
        title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : '',
        ts: raw.ts ?? raw.timestamp ?? null
      };
    } else if (fallbackResume && COURSE_MAP[fallbackResume.course]) {
      active = fallbackResume;
    }

    if (!active) {
      banner.hidden = true;
      return;
    }

    const course = COURSE_MAP[active.course];
    const linkEl = document.getElementById('resume-link');
    const badgeEl = document.getElementById('resume-course-badge');
    const titleEl = document.getElementById('resume-topic-title');
    const timeEl = document.getElementById('resume-time');

    const href = active.slug
      ? `${course.basePath}/topic/${encodeURIComponent(active.slug)}/`
      : `${course.basePath}/`;

    if (linkEl) linkEl.setAttribute('href', href);
    if (badgeEl) badgeEl.textContent = course.shortTitle;
    if (titleEl) titleEl.textContent = active.title || (active.slug ? humanizeSlug(active.slug) : course.title);
    if (timeEl) {
      const rel = active.ts ? formatRelativeTime(active.ts) : '';
      timeEl.textContent = rel ? `· ${rel}` : '';
    }

    banner.hidden = false;
  }

  // ── Search Index Loader (Lazy, Cached) ──────────────────────────────────

  let searchIndexCache = null;
  let searchIndexPromise = null;

  function normalizeIndexItem(item) {
    if (!item || typeof item !== 'object') return null;
    const course = String(item.course || '').trim();
    const slug = String(item.slug || '').trim();
    const title = String(item.title || humanizeSlug(slug)).trim();
    if (!course || !slug || !title) return null;
    const courseMeta = COURSE_MAP[course];
    const url = typeof item.url === 'string' && item.url.startsWith('/')
      ? item.url
      : `${courseMeta ? courseMeta.basePath : '/' + course}/topic/${slug}/`;
    const track = typeof item.track === 'string' ? item.track.trim() : '';
    const tags = Array.isArray(item.tags) ? item.tags.map((t) => String(t).trim()).filter(Boolean) : [];
    const kind = typeof item.kind === 'string' ? item.kind : 'topic';
    return {
      course,
      slug,
      title,
      track,
      tags,
      url,
      kind,
      _titleL: title.toLowerCase(),
      _slugL: slug.toLowerCase(),
      _trackL: track.toLowerCase(),
      _tagsL: tags.join(' ').toLowerCase()
    };
  }

  async function loadSearchIndex() {
    if (searchIndexCache) return searchIndexCache;
    if (searchIndexPromise) return searchIndexPromise;

    searchIndexPromise = fetch(SEARCH_INDEX_URL, { credentials: 'same-origin' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        const rawItems = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
        searchIndexCache = rawItems.map(normalizeIndexItem).filter(Boolean);
        return searchIndexCache;
      })
      .catch((err) => {
        searchIndexPromise = null;
        throw err;
      });

    return searchIndexPromise;
  }

  // ── Search Scoring & Highlighting ───────────────────────────────────────

  function scoreItem(item, queryLower, tokens) {
    if (!queryLower) return 1;
    let score = 0;

    if (item._slugL === queryLower || item._titleL === queryLower) score += 120;
    else if (item._titleL.startsWith(queryLower)) score += 90;
    else if (item._slugL.startsWith(queryLower)) score += 80;
    else if (item._titleL.includes(queryLower)) score += 60;
    else if (item._slugL.includes(queryLower)) score += 50;

    let matchedTokens = 0;
    for (const tok of tokens) {
      let tokHit = false;
      if (item._titleL.includes(tok)) {
        score += 24;
        tokHit = true;
      }
      if (item._slugL.includes(tok)) {
        score += 18;
        tokHit = true;
      }
      if (item._tagsL.includes(tok)) {
        score += 14;
        tokHit = true;
      }
      if (item._trackL.includes(tok)) {
        score += 10;
        tokHit = true;
      }
      if (tokHit) matchedTokens += 1;
    }

    if (tokens.length > 0 && matchedTokens === 0) return 0;
    if (matchedTokens === tokens.length) score += 20;
    return score;
  }

  function highlightMatch(text, query) {
    const safe = escapeHtml(text);
    const trimmed = query.trim();
    if (!trimmed) return safe;
    const escapedRe = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      return safe.replace(new RegExp(`(${escapedRe})`, 'ig'), '<mark>$1</mark>');
    } catch {
      return safe;
    }
  }

  // ── Modal Focus & Open/Close Management ─────────────────────────────────

  let lastFocusedEl = null;

  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    lastFocusedEl = document.activeElement;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    const anyOpen = document.querySelector('.modal-backdrop:not([hidden])');
    if (!anyOpen) document.body.style.overflow = '';
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
    }
  }

  // ── Global Cmd+K / / Search Modal ───────────────────────────────────────

  function initSearchModal() {
    const modal = document.getElementById('search-modal');
    const input = document.getElementById('search-modal-input');
    const listEl = document.getElementById('search-results-list');
    const countEl = document.getElementById('search-result-count');
    if (!modal || !input || !listEl) return;

    let activeCourse = 'all';
    let flatResults = [];
    let selectedIdx = -1;
    let indexError = false;

    function updateSelection(nextIdx) {
      if (!flatResults.length) {
        selectedIdx = -1;
        return;
      }
      selectedIdx = (nextIdx + flatResults.length) % flatResults.length;
      const items = listEl.querySelectorAll('.search-result');
      items.forEach((el, idx) => {
        const isSel = idx === selectedIdx;
        el.classList.toggle('is-selected', isSel);
        el.setAttribute('aria-selected', isSel ? 'true' : 'false');
        if (isSel) {
          input.setAttribute('aria-activedescendant', el.id);
          el.scrollIntoView({ block: 'nearest' });
        }
      });
    }

    function renderResults() {
      if (indexError) {
        listEl.innerHTML = '<div class="search-empty">Search index is not yet built. Browse any of the 4 courses directly from the portal.</div>';
        if (countEl) countEl.textContent = '';
        flatResults = [];
        return;
      }

      if (!searchIndexCache) {
        listEl.innerHTML = '<div class="search-empty">Loading search index…</div>';
        if (countEl) countEl.textContent = '';
        flatResults = [];
        return;
      }

      const rawQuery = input.value.trim();
      const queryLower = rawQuery.toLowerCase();
      const tokens = queryLower.split(/\s+/).filter(Boolean);

      const pool = activeCourse === 'all'
        ? searchIndexCache
        : searchIndexCache.filter((item) => item.course === activeCourse);

      let matches;
      if (!queryLower) {
        matches = pool.slice(0, 24);
      } else {
        matches = pool
          .map((item) => ({ item, score: scoreItem(item, queryLower, tokens) }))
          .filter((entry) => entry.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 40)
          .map((entry) => entry.item);
      }

      if (!matches.length) {
        listEl.innerHTML = `<div class="search-empty">No topics found for "${escapeHtml(rawQuery)}".</div>`;
        if (countEl) countEl.textContent = '0 results';
        flatResults = [];
        selectedIdx = -1;
        return;
      }

      // Group by course in canonical order
      const groups = new Map();
      for (const c of COURSES) groups.set(c.id, []);
      for (const item of matches) {
        if (!groups.has(item.course)) groups.set(item.course, []);
        groups.get(item.course).push(item);
      }

      flatResults = [];
      let html = '';
      let globalIdx = 0;

      for (const [courseId, items] of groups.entries()) {
        if (!items.length) continue;
        const meta = COURSE_MAP[courseId] || { shortTitle: courseId };
        html += `<div class="search-group">`;
        html += `<div class="search-group__label"><span>${escapeHtml(meta.shortTitle)}</span><span>${items.length}</span></div>`;
        for (const item of items) {
          flatResults.push(item);
          const metaLine = [item.track, item.slug].filter(Boolean).join(' · ');
          html += `
            <a class="search-result" id="search-opt-${globalIdx}" role="option" aria-selected="false" href="${escapeHtml(item.url)}">
              <span class="search-result__main">
                <span class="search-result__title">${highlightMatch(item.title, rawQuery)}</span>
                <span class="search-result__meta">${escapeHtml(metaLine)}</span>
              </span>
              <span class="search-result__badge">${escapeHtml(meta.shortTitle)}</span>
            </a>
          `;
          globalIdx += 1;
        }
        html += `</div>`;
      }

      listEl.innerHTML = html;
      if (countEl) {
        countEl.textContent = queryLower
          ? `${flatResults.length} result${flatResults.length === 1 ? '' : 's'}`
          : `Showing ${flatResults.length} of ${pool.length} topics`;
      }
      selectedIdx = -1;
      if (flatResults.length > 0) updateSelection(0);
    }

    async function openSearch(initialQuery) {
      openModal('search-modal');
      if (typeof initialQuery === 'string') {
        input.value = initialQuery;
      }
      input.focus();
      input.select();

      if (!searchIndexCache && !indexError) {
        renderResults();
        try {
          await loadSearchIndex();
          indexError = false;
        } catch {
          indexError = true;
        }
      }
      renderResults();
    }

    // Trigger buttons
    document.querySelectorAll('[data-open-search]').forEach((btn) => {
      btn.addEventListener('click', () => openSearch());
    });

    // Course filter tabs
    modal.querySelectorAll('[data-search-course]').forEach((chip) => {
      chip.addEventListener('click', () => {
        activeCourse = chip.dataset.searchCourse || 'all';
        modal.querySelectorAll('[data-search-course]').forEach((c) => {
          const active = c === chip;
          c.classList.toggle('is-active', active);
          c.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        renderResults();
        input.focus();
      });
    });

    input.addEventListener('input', () => renderResults());

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        updateSelection(selectedIdx + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        updateSelection(selectedIdx - 1);
      } else if (e.key === 'Enter' && selectedIdx >= 0 && flatResults[selectedIdx]) {
        e.preventDefault();
        window.location.href = flatResults[selectedIdx].url;
      }
    });

    // Global keyboard shortcuts (Cmd+K / Ctrl+K / /)
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (modal.hidden) openSearch();
        else closeModal('search-modal');
        return;
      }

      if (e.key === 'Escape') {
        if (!modal.hidden) closeModal('search-modal');
        const progModal = document.getElementById('progress-modal');
        if (progModal && !progModal.hidden) closeModal('progress-modal');
        return;
      }

      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && modal.hidden) {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        const isEditable = tag === 'input' || tag === 'textarea' || tag === 'select' || document.activeElement?.isContentEditable;
        if (!isEditable) {
          e.preventDefault();
          openSearch();
        }
      }
    });

    // Open from /?q=... query parameter
    try {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q');
      if (q && q.trim()) {
        openSearch(q.trim());
      }
    } catch {}

    // Expose opener for 404 inline search
    window.InDepthPortal = Object.assign(window.InDepthPortal || {}, { openSearch });
  }

  // ── Export / Import Progress JSON Modal ─────────────────────────────────

  function buildUnifiedExportBundle() {
    const coursesData = {};
    for (const course of COURSES) {
      const state = readCourseProgress(course.id);
      if (state) coursesData[course.id] = state;
    }
    const lastActive = safeParseJson(safeGetStorage('indepth:last-active'));
    return {
      schema: 'indepth-portal-v1',
      exportedAt: new Date().toISOString(),
      lastActive: lastActive || null,
      courses: coursesData
    };
  }

  function detectImportPayload(text) {
    const trimmed = (text || '').trim();
    if (!trimmed) return { ok: false, empty: true };

    const parsed = safeParseJson(trimmed);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Invalid JSON syntax. Please paste a valid JSON backup.' };
    }

    // 1. Unified portal bundle ({ schema: 'indepth-portal-v1', courses: { ... } } or { courses: { ... } })
    if (parsed.courses && typeof parsed.courses === 'object' && !Array.isArray(parsed.courses)) {
      const found = {};
      let topicCount = 0;
      for (const course of COURSES) {
        if (parsed.courses[course.id]) {
          const clean = sanitizeProgressState(parsed.courses[course.id]);
          found[course.id] = clean;
          topicCount += clean.completed.length;
        }
      }
      const courseIds = Object.keys(found);
      if (!courseIds.length) {
        return { ok: false, error: 'Unified bundle contains no recognized course entries.' };
      }
      return {
        ok: true,
        kind: 'unified',
        courses: found,
        lastActive: parsed.lastActive && typeof parsed.lastActive === 'object' ? parsed.lastActive : null,
        summary: `Unified backup detected: ${courseIds.length} course${courseIds.length === 1 ? '' : 's'}, ${topicCount} completed topic${topicCount === 1 ? '' : 's'}.`
      };
    }

    // 2. Wrapped legacy export ({ 'sd-progress-v2': {...} } or { 'sd-progress': {...} })
    if (parsed['sd-progress-v2'] || parsed['sd-progress']) {
      const inner = parsed['sd-progress-v2'] || parsed['sd-progress'];
      const clean = sanitizeProgressState(inner);
      return {
        ok: true,
        kind: 'legacy',
        state: clean,
        summary: `Legacy single-course backup detected (${clean.completed.length} completed topics). Choose target course below.`
      };
    }

    // 3. Direct legacy sd-progress-v2 / sd-progress object or array of completed slugs
    if (Array.isArray(parsed) || Array.isArray(parsed.completed) || typeof parsed.version === 'number' || parsed.quiz || parsed.builds) {
      const clean = sanitizeProgressState(parsed);
      return {
        ok: true,
        kind: 'legacy',
        state: clean,
        summary: `Legacy single-course progress detected (${clean.completed.length} completed topics). Choose target course below.`
      };
    }

    return { ok: false, error: 'Unrecognized JSON format. Expected unified portal backup or legacy sd-progress-v2 JSON.' };
  }

  function initProgressModal() {
    const openBtn = document.getElementById('open-progress-modal');
    const modal = document.getElementById('progress-modal');
    if (!openBtn || !modal) return;

    const downloadBtn = document.getElementById('export-download-btn');
    const copyBtn = document.getElementById('export-copy-btn');
    const fileInput = document.getElementById('import-file-input');
    const fileLabel = document.getElementById('import-file-label');
    const textarea = document.getElementById('import-json-input');
    const optionsBox = document.getElementById('import-options');
    const legacyField = document.getElementById('legacy-course-field');
    const targetCourseSelect = document.getElementById('import-target-course');
    const modeSelect = document.getElementById('import-mode');
    const statusBox = document.getElementById('import-status');
    const applyBtn = document.getElementById('import-apply-btn');
    const clearBtn = document.getElementById('import-clear-btn');

    let parsedPayload = null;

    function refreshValidation() {
      const result = detectImportPayload(textarea.value);
      parsedPayload = result.ok ? result : null;

      if (result.empty) {
        statusBox.hidden = true;
        optionsBox.hidden = true;
        legacyField.hidden = true;
        applyBtn.disabled = true;
        return;
      }

      statusBox.hidden = false;
      if (!result.ok) {
        statusBox.className = 'import-status import-status--err';
        statusBox.textContent = result.error;
        optionsBox.hidden = true;
        legacyField.hidden = true;
        applyBtn.disabled = true;
        return;
      }

      statusBox.className = 'import-status import-status--ok';
      statusBox.textContent = result.summary;
      optionsBox.hidden = false;
      legacyField.hidden = result.kind !== 'legacy';
      applyBtn.disabled = false;
    }

    openBtn.addEventListener('click', () => {
      openModal('progress-modal');
      refreshValidation();
    });

    downloadBtn?.addEventListener('click', () => {
      const bundle = buildUnifiedExportBundle();
      const json = JSON.stringify(bundle, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `indepth-progress-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Progress JSON downloaded');
    });

    copyBtn?.addEventListener('click', async () => {
      const json = JSON.stringify(buildUnifiedExportBundle(), null, 2);
      try {
        await navigator.clipboard.writeText(json);
        showToast('Progress JSON copied to clipboard');
      } catch {
        showToast('Clipboard blocked. Use Download JSON instead.');
      }
    });

    fileInput?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (fileLabel) fileLabel.textContent = file.name;
      const reader = new FileReader();
      reader.onload = () => {
        textarea.value = typeof reader.result === 'string' ? reader.result : '';
        refreshValidation();
      };
      reader.readAsText(file);
    });

    textarea?.addEventListener('input', refreshValidation);

    clearBtn?.addEventListener('click', () => {
      textarea.value = '';
      if (fileInput) fileInput.value = '';
      if (fileLabel) fileLabel.textContent = 'Choose a .json backup file or paste JSON below';
      refreshValidation();
    });

    applyBtn?.addEventListener('click', () => {
      if (!parsedPayload || !parsedPayload.ok) return;
      const mode = modeSelect?.value === 'replace' ? 'replace' : 'merge';

      let changedCourses = [];
      if (parsedPayload.kind === 'unified') {
        for (const [courseId, incoming] of Object.entries(parsedPayload.courses)) {
          const existing = readCourseProgress(courseId);
          const next = mode === 'merge' && existing ? mergeProgressStates(existing, incoming) : incoming;
          writeCourseProgress(courseId, next);
          changedCourses.push(courseId);
        }
        if (parsedPayload.lastActive && COURSE_MAP[parsedPayload.lastActive.course]) {
          safeSetStorage('indepth:last-active', JSON.stringify(parsedPayload.lastActive));
        }
      } else if (parsedPayload.kind === 'legacy') {
        const targetId = targetCourseSelect?.value || 'system-design';
        if (!COURSE_MAP[targetId]) return;
        const existing = readCourseProgress(targetId);
        const next = mode === 'merge' && existing
          ? mergeProgressStates(existing, parsedPayload.state)
          : parsedPayload.state;
        writeCourseProgress(targetId, next);
        changedCourses.push(targetId);
      }

      if (changedCourses.length && typeof window.dispatchEvent === 'function' && typeof window.CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('indepth:progress-changed', {
          detail: { courses: changedCourses, mode: mode === 'replace' ? 'replace' : 'merge' }
        }));
      }

      hydrateProgressUI();
      closeModal('progress-modal');
      showToast('Progress imported successfully');
    });
  }

  // ── Smart 404 Suggestions ───────────────────────────────────────────────

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    const curr = new Array(b.length + 1);
    for (let i = 1; i <= a.length; i += 1) {
      curr[0] = i;
      for (let j = 1; j <= b.length; j += 1) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      }
      for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
    }
    return prev[b.length];
  }

  function initNotFoundPage() {
    const pathEl = document.getElementById('not-found-path');
    const suggestionsBox = document.getElementById('not-found-suggestions');
    const suggestionsList = document.getElementById('not-found-suggestions-list');
    const searchForm = document.getElementById('not-found-search-form');
    const searchInput = document.getElementById('not-found-search-input');

    if (!pathEl && !suggestionsBox) return;

    const pathname = window.location.pathname || '/';
    if (pathEl) pathEl.textContent = pathname;

    if (searchForm && searchInput) {
      searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = searchInput.value.trim();
        if (window.InDepthPortal?.openSearch) {
          window.InDepthPortal.openSearch(q);
        } else {
          window.location.href = q ? `/?q=${encodeURIComponent(q)}` : '/';
        }
      });
    }

    if (!suggestionsBox || !suggestionsList) return;

    const segments = pathname
      .toLowerCase()
      .split('/')
      .filter((s) => s && s !== 'topic' && s !== 'wiki' && s !== 'index.html' && s !== '404.html');

    const hintedCourse = COURSE_MAP[segments[0]] ? segments[0] : null;
    const slugSegment = segments[segments.length - 1] || '';
    const slugTokens = slugSegment.split(/[-_.\s]+/).filter((t) => t.length >= 2);

    if (!slugSegment) return;

    loadSearchIndex()
      .then((items) => {
        if (!items.length) return;

        const scored = items
          .map((item) => {
            let score = 0;
            if (item._slugL === slugSegment) score += 200;
            else if (item._slugL.includes(slugSegment) || slugSegment.includes(item._slugL)) score += 90;

            for (const tok of slugTokens) {
              if (item._slugL.includes(tok)) score += 30;
              if (item._titleL.includes(tok)) score += 25;
              if (item._tagsL.includes(tok)) score += 15;
            }

            const dist = levenshtein(slugSegment.slice(0, 32), item._slugL.slice(0, 32));
            const maxLen = Math.max(slugSegment.length, item._slugL.length, 1);
            const sim = 1 - dist / maxLen;
            if (sim > 0.45) score += Math.round(sim * 60);

            if (hintedCourse && item.course === hintedCourse && score > 0) {
              score += 18;
            }

            return { item, score };
          })
          .filter((entry) => entry.score >= 25)
          .sort((a, b) => b.score - a.score)
          .slice(0, 6);

        if (!scored.length) return;

        suggestionsList.innerHTML = scored
          .map(({ item }) => {
            const meta = COURSE_MAP[item.course] || { shortTitle: item.course };
            const sub = [item.track, item.url].filter(Boolean).join(' · ');
            return `
              <a class="search-result" href="${escapeHtml(item.url)}">
                <span class="search-result__main">
                  <span class="search-result__title">${escapeHtml(item.title)}</span>
                  <span class="search-result__meta">${escapeHtml(sub)}</span>
                </span>
                <span class="search-result__badge">${escapeHtml(meta.shortTitle)}</span>
              </a>
            `;
          })
          .join('');

        suggestionsBox.hidden = false;
      })
      .catch(() => {
        // Silently ignore if search index isn't generated yet
      });
  }

  // ── Shared Modal Close Handlers ─────────────────────────────────────────

  function initModalClosers() {
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });
  }

  // ── Bootstrap ───────────────────────────────────────────────────────────

  document.addEventListener('DOMContentLoaded', () => {
    initThemeToggle();
    initModalClosers();
    hydrateProgressUI();
    initSearchModal();
    initProgressModal();
    initNotFoundPage();
  });

  window.addEventListener('indepth:progress-hydrated', () => {
    hydrateProgressUI();
  });
})();

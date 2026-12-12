/**
 * Optional VedGupta SSO (sso.vedgupta.in) + Automatic Silent Cloud Sync
 * - Zero forced login: anonymous localStorage mode works out of the box.
 * - Zero worker calls for guests: only hits /api/* when `indepth_has_session` cookie
 *   is present or returning from OAuth login (`?auth=signed_in`).
 * - Silent, automatic sync with session caching, payload deduplication, and
 *   two-tier debouncing (5s active changes, 30s passive navigation/timer updates).
 */
(function (root) {
  'use strict';

  var COURSES = ['system-design', 'dsa', 'sql', 'cmdline'];
  var ACTIVE_DEBOUNCE_MS = 5000;
  var PASSIVE_DEBOUNCE_MS = 30000;
  var PROFILE_TTL_MS = 30 * 60 * 1000;
  var PULL_TTL_MS = 15 * 60 * 1000;

  var HINT_COOKIE_NAME = 'indepth_has_session';
  var PROFILE_CACHE_KEY = 'indepth:auth-profile';
  var LAST_PULL_KEY = 'indepth:last-cloud-pull';
  var LAST_HASH_KEY = 'indepth:last-sync-hash';

  var CODELAB_PREFIXES = COURSES.map(function (c) {
    return 'indepth:' + c + ':codelab:';
  });

  var authState = {
    loaded: false,
    authenticated: false,
    dbConfigured: false,
    user: null,
    menuOpen: false
  };

  var dirtyCourses = new Set();
  var dirtyMeta = false;
  var pendingMode = 'replace';
  var pendingPriority = 'passive';
  var debounceTimer = null;
  var inFlightSync = null;
  var toastTimer = null;
  var justSignedIn = false;

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeLocalGet(key) {
    try {
      return root.localStorage ? root.localStorage.getItem(key) : null;
    } catch (_) {
      return null;
    }
  }

  function safeLocalSet(key, val) {
    try {
      if (!root.localStorage) return false;
      root.localStorage.setItem(key, String(val));
      return true;
    } catch (_) {
      return false;
    }
  }

  function safeSessionGet(key) {
    try {
      return root.sessionStorage ? root.sessionStorage.getItem(key) : null;
    } catch (_) {
      return null;
    }
  }

  function safeSessionSet(key, val) {
    try {
      if (!root.sessionStorage) return false;
      root.sessionStorage.setItem(key, String(val));
      return true;
    } catch (_) {
      return false;
    }
  }

  function safeSessionRemove(key) {
    try {
      if (root.sessionStorage) root.sessionStorage.removeItem(key);
    } catch (_) {}
  }

  function safeParseJson(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function hasHintCookie() {
    if (typeof document === 'undefined' || !document.cookie) return false;
    return document.cookie.split(';').some(function (part) {
      var idx = part.indexOf('=');
      if (idx <= 0) return false;
      return part.slice(0, idx).trim() === HINT_COOKIE_NAME && part.slice(idx + 1).trim() === '1';
    });
  }

  function clearClientHintCookie() {
    if (typeof document === 'undefined') return;
    try {
      document.cookie = HINT_COOKIE_NAME + '=; Path=/; Max-Age=0; SameSite=Lax';
    } catch (_) {}
  }

  function clearSessionCaches() {
    safeSessionRemove(PROFILE_CACHE_KEY);
    safeSessionRemove(LAST_PULL_KEY);
    safeSessionRemove(LAST_HASH_KEY);
  }

  function fnv1aHash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function showToast(message) {
    if (typeof document === 'undefined' || !document.body) return;
    var el = document.getElementById('portal-toast') || document.getElementById('ds-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ds-toast';
      el.className = 'ds-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.hidden = false;
    el.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-visible');
      if (el.id === 'ds-toast') {
        setTimeout(function () {
          el.hidden = true;
        }, 200);
      }
    }, 2600);
  }

  function getInitials(user) {
    var src = (user && (user.name || user.email)) || 'U';
    var parts = String(src).trim().split(/[\s@._-]+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return String(src).slice(0, 2).toUpperCase();
  }

  function getShortName(user) {
    var name = (user && user.name) || (user && user.email && user.email.split('@')[0]) || 'Account';
    var trimmed = String(name).trim();
    if (trimmed.length <= 16) return trimmed;
    var first = trimmed.split(/\s+/)[0];
    return first.length <= 16 ? first : first.slice(0, 15) + '…';
  }

  function pickLaterIso(a, b) {
    if (!a) return b || null;
    if (!b) return a || null;
    return String(a) >= String(b) ? a : b;
  }

  function pickNewerSrsCard(a, b) {
    if (!a) return b;
    if (!b) return a;
    var aRev = a.lastReviewed || a.updatedAt || '';
    var bRev = b.lastReviewed || b.updatedAt || '';
    if (aRev !== bRev) return bRev > aRev ? b : a;
    var aDue = a.dueAt || '';
    var bDue = b.dueAt || '';
    if (aDue !== bDue) return bDue > aDue ? b : a;
    return (b.repetition || 0) >= (a.repetition || 0) ? b : a;
  }

  function sanitizeProgress(raw) {
    var clean = {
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
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;

    if (Array.isArray(raw.completed)) {
      clean.completed = Array.from(new Set(raw.completed.filter(function (s) {
        return typeof s === 'string' && s.trim();
      })));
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
      Object.keys(raw.timeOnUnit).forEach(function (k) {
        var v = raw.timeOnUnit[k];
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) clean.timeOnUnit[k] = v;
      });
    }
    if (raw.quiz && typeof raw.quiz === 'object' && !Array.isArray(raw.quiz)) {
      Object.keys(raw.quiz).forEach(function (k) {
        var v = raw.quiz[k];
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          clean.quiz[k] = {
            attempts: typeof v.attempts === 'number' && v.attempts >= 0 ? Math.round(v.attempts) : 0,
            correct: Boolean(v.correct),
            lastAt: typeof v.lastAt === 'string' ? v.lastAt : null
          };
        }
      });
    }
    if (raw.srs && typeof raw.srs === 'object' && !Array.isArray(raw.srs)) {
      Object.keys(raw.srs).forEach(function (k) {
        var v = raw.srs[k];
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          clean.srs[k] = Object.assign({}, v);
        }
      });
    }
    if (raw.streak && typeof raw.streak === 'object' && !Array.isArray(raw.streak)) {
      clean.streak = {
        current: typeof raw.streak.current === 'number' && raw.streak.current >= 0 ? Math.round(raw.streak.current) : 0,
        longest: typeof raw.streak.longest === 'number' && raw.streak.longest >= 0 ? Math.round(raw.streak.longest) : 0,
        lastActiveDay: typeof raw.streak.lastActiveDay === 'string' ? raw.streak.lastActiveDay : null
      };
    }
    if (raw.notes && typeof raw.notes === 'object' && !Array.isArray(raw.notes)) {
      Object.keys(raw.notes).forEach(function (k) {
        if (typeof raw.notes[k] === 'string') clean.notes[k] = raw.notes[k];
      });
    }
    if (Array.isArray(raw.bookmarks)) {
      clean.bookmarks = Array.from(new Set(raw.bookmarks.filter(function (s) {
        return typeof s === 'string' && s.trim();
      })));
    }
    if (raw.builds && typeof raw.builds === 'object' && !Array.isArray(raw.builds)) {
      Object.keys(raw.builds).forEach(function (k) {
        var v = raw.builds[k];
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          clean.builds[k] = {
            completedSteps: Array.isArray(v.completedSteps) ? Array.from(new Set(v.completedSteps)) : [],
            completed: Boolean(v.completed),
            updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : null
          };
        }
      });
    }
    return clean;
  }

  function mergeLocalProgress(existing, incoming) {
    var a = sanitizeProgress(existing);
    var b = sanitizeProgress(incoming);

    var timeOnUnit = Object.assign({}, a.timeOnUnit);
    Object.keys(b.timeOnUnit).forEach(function (k) {
      timeOnUnit[k] = Math.max(timeOnUnit[k] || 0, b.timeOnUnit[k]);
    });

    var quiz = Object.assign({}, a.quiz);
    Object.keys(b.quiz).forEach(function (k) {
      var prev = quiz[k];
      var next = b.quiz[k];
      if (!prev) {
        quiz[k] = next;
      } else {
        quiz[k] = {
          attempts: Math.max(prev.attempts || 0, next.attempts || 0),
          correct: Boolean(prev.correct || next.correct),
          lastAt: pickLaterIso(prev.lastAt, next.lastAt)
        };
      }
    });

    var srs = Object.assign({}, a.srs);
    Object.keys(b.srs).forEach(function (k) {
      srs[k] = pickNewerSrsCard(srs[k], b.srs[k]);
    });

    var builds = Object.assign({}, a.builds);
    Object.keys(b.builds).forEach(function (k) {
      var prev = builds[k];
      var next = b.builds[k];
      if (!prev) {
        builds[k] = next;
      } else {
        builds[k] = {
          completedSteps: Array.from(new Set((prev.completedSteps || []).concat(next.completedSteps || []))),
          completed: Boolean(prev.completed || next.completed),
          updatedAt: pickLaterIso(prev.updatedAt, next.updatedAt)
        };
      }
    });

    var notes = Object.assign({}, a.notes);
    Object.keys(b.notes).forEach(function (k) {
      if (b.notes[k].trim() || !(k in notes)) {
        notes[k] = b.notes[k];
      }
    });

    var startedAt = a.startedAt && b.startedAt
      ? (a.startedAt < b.startedAt ? a.startedAt : b.startedAt)
      : (a.startedAt || b.startedAt);

    return {
      version: 2,
      completed: Array.from(new Set(a.completed.concat(b.completed))),
      lastVisited: b.lastVisited || a.lastVisited,
      startedAt: startedAt,
      timeOnUnit: timeOnUnit,
      quiz: quiz,
      srs: srs,
      streak: {
        current: Math.max(a.streak.current, b.streak.current),
        longest: Math.max(a.streak.longest, b.streak.longest),
        lastActiveDay: pickLaterIso(a.streak.lastActiveDay, b.streak.lastActiveDay)
      },
      notes: notes,
      bookmarks: Array.from(new Set(a.bookmarks.concat(b.bookmarks))),
      builds: builds,
      xp: Math.max(a.xp, b.xp)
    };
  }

  function collectLocalSnapshot(courseIds) {
    var courses = {};
    var targets = Array.isArray(courseIds) ? courseIds : COURSES;
    targets.forEach(function (cid) {
      var raw = safeLocalGet('indepth:' + cid + ':progress-v2');
      var parsed = safeParseJson(raw);
      if (parsed) {
        courses[cid] = sanitizeProgress(parsed);
      }
    });

    var lastActive = safeParseJson(safeLocalGet('indepth:last-active'));
    var extras = {};
    try {
      if (root.localStorage) {
        for (var i = 0; i < root.localStorage.length; i++) {
          var key = root.localStorage.key(i);
          if (!key) continue;
          var isExtra =
            key === 'indepth:sql:solved-challenges' ||
            key === 'indepth:sql:pg-mastery' ||
            CODELAB_PREFIXES.some(function (prefix) {
              return key.indexOf(prefix) === 0;
            });
          if (isExtra) {
            var val = safeLocalGet(key);
            if (val !== null) extras[key] = val;
          }
        }
      }
    } catch (_) {}

    return { courses: courses, lastActive: lastActive, extras: extras };
  }

  function computeFullSnapshotHash() {
    var full = collectLocalSnapshot(COURSES);
    return fnv1aHash(JSON.stringify(full));
  }

  function applyCloudPayloadToLocal(payload, overwriteCourses) {
    if (!payload || typeof payload !== 'object') return;
    root.__INDEPTH_HYDRATING__ = true;
    try {
      var courses = payload.courses && typeof payload.courses === 'object' ? payload.courses : {};
      Object.keys(courses).forEach(function (cid) {
        if (COURSES.indexOf(cid) < 0) return;
        var key = 'indepth:' + cid + ':progress-v2';
        var cloudState = sanitizeProgress(courses[cid]);
        if (overwriteCourses) {
          safeLocalSet(key, JSON.stringify(cloudState));
        } else {
          var existing = safeParseJson(safeLocalGet(key));
          var merged = existing ? mergeLocalProgress(existing, cloudState) : cloudState;
          safeLocalSet(key, JSON.stringify(merged));
        }
      });

      if (payload.lastActive && typeof payload.lastActive === 'object' && payload.lastActive.slug) {
        var curLast = safeParseJson(safeLocalGet('indepth:last-active'));
        if (!curLast || (payload.lastActive.ts || 0) >= (curLast.ts || 0)) {
          safeLocalSet('indepth:last-active', JSON.stringify(payload.lastActive));
        }
      }

      if (payload.extras && typeof payload.extras === 'object') {
        Object.keys(payload.extras).forEach(function (k) {
          var val = payload.extras[k];
          if (typeof val === 'string') {
            safeLocalSet(k, val);
          }
        });
      }
    } finally {
      root.__INDEPTH_HYDRATING__ = false;
    }

    safeSessionSet(LAST_HASH_KEY, computeFullSnapshotHash());
    if (typeof root.dispatchEvent === 'function' && typeof root.CustomEvent === 'function') {
      root.dispatchEvent(new root.CustomEvent('indepth:progress-hydrated', { detail: { payload: payload } }));
    }
  }

  function handleUnauthorized() {
    authState.authenticated = false;
    authState.user = null;
    authState.menuOpen = false;
    clearSessionCaches();
    clearClientHintCookie();
    renderAllSlots();
  }

  async function pushProgress(mode, courseList) {
    if (!authState.authenticated || !authState.dbConfigured) return null;
    if (inFlightSync) {
      try {
        await inFlightSync;
      } catch (_) {}
    }

    var currentHash = computeFullSnapshotHash();
    if (mode !== 'merge' && safeSessionGet(LAST_HASH_KEY) === currentHash) {
      return null;
    }

    var snap = collectLocalSnapshot(courseList);
    var task = (async function () {
      try {
        var res = await fetch('/api/progress', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: mode === 'replace' ? 'replace' : 'merge',
            courses: snap.courses,
            lastActive: snap.lastActive,
            extras: snap.extras
          })
        });
        if (res.status === 401) {
          handleUnauthorized();
          return null;
        }
        if (!res.ok) return null;
        var data = await res.json();
        if (mode === 'merge') {
          applyCloudPayloadToLocal(data, true);
          safeSessionSet(LAST_PULL_KEY, String(Date.now()));
        } else {
          safeSessionSet(LAST_HASH_KEY, currentHash);
        }
        return data;
      } catch (_) {
        return null;
      } finally {
        inFlightSync = null;
      }
    })();

    inFlightSync = task;
    return task;
  }

  async function pullAndHydrate() {
    if (!authState.authenticated || !authState.dbConfigured) return null;
    try {
      var res = await fetch('/api/progress', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' }
      });
      if (res.status === 401) {
        handleUnauthorized();
        return null;
      }
      if (!res.ok) return null;
      var data = await res.json();
      applyCloudPayloadToLocal(data, false);
      safeSessionSet(LAST_PULL_KEY, String(Date.now()));
      return data;
    } catch (_) {
      return null;
    }
  }

  function scheduleSync() {
    if (!authState.authenticated || !authState.dbConfigured) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    var delay = pendingPriority === 'active' ? ACTIVE_DEBOUNCE_MS : PASSIVE_DEBOUNCE_MS;
    debounceTimer = setTimeout(function () {
      debounceTimer = null;
      var coursesToSync = Array.from(dirtyCourses);
      var modeToUse = pendingMode;
      dirtyCourses.clear();
      dirtyMeta = false;
      pendingMode = 'replace';
      pendingPriority = 'passive';
      pushProgress(modeToUse, coursesToSync);
    }, delay);
  }

  function flushDirtyKeepalive() {
    if (!authState.authenticated || !authState.dbConfigured) return;
    if (!dirtyCourses.size && !dirtyMeta) return;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    var coursesToSync = Array.from(dirtyCourses);
    var modeToUse = pendingMode;
    dirtyCourses.clear();
    dirtyMeta = false;
    pendingMode = 'replace';
    pendingPriority = 'passive';

    var currentHash = computeFullSnapshotHash();
    if (modeToUse !== 'merge' && safeSessionGet(LAST_HASH_KEY) === currentHash) {
      return;
    }

    var snap = collectLocalSnapshot(coursesToSync);
    try {
      fetch('/api/progress', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: modeToUse === 'merge' ? 'merge' : 'replace',
          courses: snap.courses,
          lastActive: snap.lastActive,
          extras: snap.extras
        }),
        keepalive: true
      }).catch(function () {});
      safeSessionSet(LAST_HASH_KEY, currentHash);
    } catch (_) {}
  }

  function signIn() {
    if (typeof root.location === 'undefined' || root.location.protocol === 'file:') return;
    var returnTo = (root.location.pathname || '/') + (root.location.search || '') + (root.location.hash || '');
    root.location.href = '/api/auth/login?returnTo=' + encodeURIComponent(returnTo);
  }

  async function signOut() {
    authState.menuOpen = false;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    dirtyCourses.clear();
    dirtyMeta = false;

    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      });
    } catch (_) {}

    handleUnauthorized();
    showToast('Signed out — local progress kept in this browser');
  }

  function renderAvatarHtml(user) {
    var initials = escapeHtml(getInitials(user));
    if (user && user.picture) {
      return (
        '<span class="auth-avatar">' +
          '<img src="' + escapeHtml(user.picture) + '" alt="" referrerpolicy="no-referrer" data-auth-avatar-img>' +
          '<span class="auth-avatar__fallback" hidden>' + initials + '</span>' +
        '</span>'
      );
    }
    return '<span class="auth-avatar">' + initials + '</span>';
  }

  function renderTopbarSlot() {
    var slot = document.getElementById('auth-slot');
    if (!slot) return;
    if (typeof root.location !== 'undefined' && root.location.protocol === 'file:') {
      slot.innerHTML = '';
      return;
    }

    if (!authState.authenticated || !authState.user) {
      slot.innerHTML =
        '<div class="auth-trigger-wrap">' +
          '<button type="button" class="auth-icon-btn" data-auth-action="signin" aria-label="Please sign in to keep your progress and more" aria-describedby="auth-login-tooltip">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
              '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>' +
              '<polyline points="10 17 15 12 10 7"/>' +
              '<line x1="15" y1="12" x2="3" y2="12"/>' +
            '</svg>' +
          '</button>' +
          '<span class="auth-tooltip" id="auth-login-tooltip" role="tooltip">Please sign in to keep your progress and more</span>' +
        '</div>';
      return;
    }

    var user = authState.user;
    var shortName = escapeHtml(getShortName(user));
    var fullName = escapeHtml(user.name || 'Signed in');
    var email = escapeHtml(user.email || '');

    slot.innerHTML =
      '<div class="auth-dropdown">' +
        '<button type="button" class="auth-user-btn" data-auth-action="toggle-menu" aria-haspopup="menu" aria-expanded="' + (authState.menuOpen ? 'true' : 'false') + '" title="' + fullName + '">' +
          renderAvatarHtml(user) +
          '<span class="auth-user-btn__name">' + shortName + '</span>' +
          '<svg class="auth-user-btn__chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="m6 9 6 6 6-6"/>' +
          '</svg>' +
        '</button>' +
        '<div class="auth-menu" role="menu" aria-label="Account menu"' + (authState.menuOpen ? '' : ' hidden') + '>' +
          '<div class="auth-menu__eyebrow">Account</div>' +
          '<div class="auth-menu__header">' +
            '<div class="auth-menu__name">' + fullName + '</div>' +
            (email ? '<div class="auth-menu__email">' + email + '</div>' : '') +
          '</div>' +
          '<div class="auth-menu__divider" role="separator"></div>' +
          '<button type="button" class="auth-menu__item" role="menuitem" data-auth-action="signout">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
              '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>' +
              '<polyline points="16 17 21 12 16 7"/>' +
              '<line x1="21" y1="12" x2="9" y2="12"/>' +
            '</svg>' +
            '<span>Sign out</span>' +
          '</button>' +
        '</div>' +
      '</div>';

    var img = slot.querySelector('[data-auth-avatar-img]');
    if (img) {
      img.addEventListener('error', function () {
        img.hidden = true;
        var fb = img.nextElementSibling;
        if (fb) fb.hidden = false;
      }, { once: true });
    }
  }

  function renderPortalCopy() {
    var desc = document.getElementById('progress-strip-desc');
    if (!desc) return;
    if (authState.authenticated && authState.user) {
      desc.textContent = 'Progress is synced automatically across your devices. Export or import JSON anytime.';
    } else {
      desc.textContent = 'Saved locally in your browser — sign in anytime to sync across devices, or export/import JSON.';
    }
  }

  function renderDashboardSlots() {
    var nodes = document.querySelectorAll('[data-auth-dashboard-sync]');
    if (!nodes.length) return;
    nodes.forEach(function (el) {
      if (typeof root.location !== 'undefined' && root.location.protocol === 'file:') {
        el.innerHTML = '';
        el.hidden = true;
        return;
      }
      el.hidden = false;
      if (!authState.authenticated || !authState.user) {
        el.innerHTML =
          '<div class="auth-sync-card__body">' +
            '<p class="auth-sync-card__desc">Progress is saved locally in this browser. Sign in to sync automatically across devices.</p>' +
            '<button type="button" class="eco-btn eco-btn--sm" data-auth-action="signin">Sign in</button>' +
          '</div>';
        return;
      }

      el.innerHTML =
        '<div class="auth-sync-card__body">' +
          '<p class="auth-sync-card__desc">Signed in as <strong>' + escapeHtml(authState.user.name || authState.user.email || 'Account') + '</strong> · Progress saves automatically.</p>' +
          '<button type="button" class="eco-btn eco-btn--sm" data-auth-action="signout">Sign out</button>' +
        '</div>';
    });
  }

  function renderAllSlots() {
    renderTopbarSlot();
    renderPortalCopy();
    renderDashboardSlots();
  }

  function handleUrlAuthParams() {
    try {
      var url = new URL(root.location.href);
      var authParam = url.searchParams.get('auth');
      var errParam = url.searchParams.get('auth_error');
      if (!authParam && !errParam) return;

      if (authParam === 'signed_in') {
        justSignedIn = true;
      }
      url.searchParams.delete('auth');
      url.searchParams.delete('auth_error');
      var nextUrl = url.pathname + (url.search ? url.search : '') + (url.hash || '');
      if (root.history && typeof root.history.replaceState === 'function') {
        root.history.replaceState(null, '', nextUrl);
      }

      if (errParam) {
        showToast('Sign-in was not completed — your progress stays saved locally.');
      }
    } catch (_) {}
  }

  function bindGlobalEvents() {
    if (typeof document === 'undefined') return;

    document.addEventListener('click', function (e) {
      var actionEl = e.target && e.target.closest ? e.target.closest('[data-auth-action]') : null;
      if (actionEl) {
        var action = actionEl.getAttribute('data-auth-action');
        if (action === 'signin') {
          signIn();
        } else if (action === 'signout') {
          signOut();
        } else if (action === 'toggle-menu') {
          e.stopPropagation();
          authState.menuOpen = !authState.menuOpen;
          renderTopbarSlot();
        }
        return;
      }

      if (authState.menuOpen) {
        var inside = e.target && e.target.closest ? e.target.closest('.auth-dropdown') : null;
        if (!inside) {
          authState.menuOpen = false;
          renderTopbarSlot();
        }
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && authState.menuOpen) {
        authState.menuOpen = false;
        renderTopbarSlot();
      }
    });

    root.addEventListener('indepth:progress-changed', function (e) {
      if (root.__INDEPTH_HYDRATING__) return;
      if (!authState.authenticated || !authState.dbConfigured) return;
      var detail = (e && e.detail) || {};
      if (detail.mode === 'merge') {
        pendingMode = 'merge';
      }
      if (detail.priority === 'active' || detail.mode === 'merge') {
        pendingPriority = 'active';
      }
      if (Array.isArray(detail.courses)) {
        detail.courses.forEach(function (cid) { dirtyCourses.add(cid); });
      } else if (detail.courseId && COURSES.indexOf(detail.courseId) >= 0) {
        dirtyCourses.add(detail.courseId);
      } else {
        dirtyMeta = true;
      }
      scheduleSync();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        flushDirtyKeepalive();
      }
    });

    root.addEventListener('pagehide', flushDirtyKeepalive);
  }

  async function init() {
    handleUrlAuthParams();
    bindGlobalEvents();

    // Zero API calls for signed-out guests
    if (!hasHintCookie() && !justSignedIn) {
      authState.loaded = true;
      authState.authenticated = false;
      authState.user = null;
      renderAllSlots();
      return;
    }

    // Use session-cached profile across intra-session page loads
    var cachedProfile = safeParseJson(safeSessionGet(PROFILE_CACHE_KEY));
    var profileFresh = Boolean(
      !justSignedIn &&
      cachedProfile &&
      cachedProfile.user &&
      typeof cachedProfile.ts === 'number' &&
      Date.now() - cachedProfile.ts < PROFILE_TTL_MS
    );

    if (profileFresh) {
      authState.loaded = true;
      authState.authenticated = true;
      authState.dbConfigured = Boolean(cachedProfile.dbConfigured);
      authState.user = cachedProfile.user;
      renderAllSlots();

      if (authState.dbConfigured) {
        var lastPullTs = parseInt(safeSessionGet(LAST_PULL_KEY) || '0', 10) || 0;
        if (Date.now() - lastPullTs >= PULL_TTL_MS) {
          await pullAndHydrate();
        }
      }
      return;
    }

    try {
      var res = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' }
      });
      var ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
      if (!res.ok || ct.indexOf('application/json') === -1) {
        authState.loaded = true;
        renderAllSlots();
        return;
      }
      var data = await res.json();
      authState.loaded = true;
      authState.dbConfigured = Boolean(data.dbConfigured);
      authState.authenticated = Boolean(data.authenticated && data.user);
      authState.user = data.user || null;

      if (!authState.authenticated) {
        clearSessionCaches();
        clearClientHintCookie();
        renderAllSlots();
        return;
      }

      safeSessionSet(PROFILE_CACHE_KEY, JSON.stringify({
        user: authState.user,
        dbConfigured: authState.dbConfigured,
        ts: Date.now()
      }));
      renderAllSlots();

      if (authState.dbConfigured) {
        if (justSignedIn) {
          await pushProgress('merge', COURSES);
          showToast('Signed in as ' + getShortName(authState.user));
        } else {
          var lastPull = parseInt(safeSessionGet(LAST_PULL_KEY) || '0', 10) || 0;
          if (Date.now() - lastPull >= PULL_TTL_MS) {
            await pullAndHydrate();
          }
        }
      } else if (justSignedIn) {
        showToast('Signed in as ' + getShortName(authState.user));
      }
    } catch (_) {
      authState.loaded = true;
      renderAllSlots();
    }
  }

  var api = {
    init: init,
    refreshSlots: renderAllSlots,
    signIn: signIn,
    signOut: signOut,
    getState: function () {
      return Object.assign({}, authState);
    }
  };

  root.InDepthAuth = api;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);

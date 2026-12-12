/**
 * Optional VedGupta SSO (sso.vedgupta.in) + Turso Cloud Progress Sync
 * - Zero forced login: anonymous localStorage mode always works out of the box.
 * - Gracefully no-ops on pure static servers where /api/auth/me is unavailable.
 */
(function (root) {
  'use strict';

  var COURSES = ['system-design', 'dsa', 'sql', 'cmdline'];
  var SYNC_DEBOUNCE_MS = 1500;
  var CODELAB_PREFIXES = COURSES.map(function (c) {
    return 'indepth:' + c + ':codelab:';
  });

  var authState = {
    loaded: false,
    available: false,
    configured: false,
    dbConfigured: false,
    authenticated: false,
    user: null,
    syncStatus: 'idle', // idle | syncing | synced | error | local
    lastSyncedAt: null,
    menuOpen: false
  };

  var dirtyCourses = new Set();
  var dirtyMeta = false;
  var pendingMode = 'replace';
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

  function safeParseJson(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function hashSub(sub) {
    var str = String(sub || '');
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
    }, 2800);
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

  function formatRelativeTime(isoOrTs) {
    if (!isoOrTs) return '';
    var ts = typeof isoOrTs === 'number' ? isoOrTs : Date.parse(isoOrTs);
    if (!Number.isFinite(ts)) return '';
    var sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (sec < 10) return 'just now';
    if (sec < 60) return sec + 's ago';
    if (sec < 3600) return Math.floor(sec / 60) + 'm ago';
    if (sec < 86400) return Math.floor(sec / 3600) + 'h ago';
    return Math.floor(sec / 86400) + 'd ago';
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

    if (typeof root.dispatchEvent === 'function' && typeof root.CustomEvent === 'function') {
      root.dispatchEvent(new root.CustomEvent('indepth:progress-hydrated', { detail: { payload: payload } }));
    }
  }

  function updateSyncStatus(status, updatedAt) {
    authState.syncStatus = status;
    if (updatedAt) authState.lastSyncedAt = updatedAt;
    renderAllSlots();
  }

  async function pushProgress(mode, courseList) {
    if (!authState.authenticated || !authState.dbConfigured) return null;
    if (inFlightSync) {
      try {
        await inFlightSync;
      } catch (_) {}
    }

    var snap = collectLocalSnapshot(courseList);
    updateSyncStatus('syncing');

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
          authState.authenticated = false;
          authState.user = null;
          updateSyncStatus('idle');
          return null;
        }
        if (!res.ok) {
          updateSyncStatus('error');
          return null;
        }
        var data = await res.json();
        applyCloudPayloadToLocal(data, mode === 'merge');
        updateSyncStatus('synced', data.updatedAt || new Date().toISOString());
        return data;
      } catch (_) {
        updateSyncStatus('error');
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
    updateSyncStatus('syncing');
    try {
      var res = await fetch('/api/progress', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' }
      });
      if (res.status === 401) {
        authState.authenticated = false;
        authState.user = null;
        updateSyncStatus('idle');
        return null;
      }
      if (!res.ok) {
        updateSyncStatus('error');
        return null;
      }
      var data = await res.json();
      applyCloudPayloadToLocal(data, false);
      updateSyncStatus('synced', data.updatedAt || new Date().toISOString());
      return data;
    } catch (_) {
      updateSyncStatus('error');
      return null;
    }
  }

  function scheduleSync() {
    if (!authState.authenticated || !authState.dbConfigured) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      debounceTimer = null;
      var coursesToSync = Array.from(dirtyCourses);
      var modeToUse = pendingMode;
      dirtyCourses.clear();
      dirtyMeta = false;
      pendingMode = 'replace';
      pushProgress(modeToUse, coursesToSync);
    }, SYNC_DEBOUNCE_MS);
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
    } catch (_) {}
  }

  function signIn() {
    if (!authState.loaded) return;
    if (!authState.available || !authState.configured) {
      showToast('Cloud sync is not configured yet — your progress is saved locally in this browser.');
      return;
    }
    var returnTo = (root.location.pathname || '/') + (root.location.search || '') + (root.location.hash || '');
    root.location.href = '/api/auth/login?returnTo=' + encodeURIComponent(returnTo);
  }

  async function signOut() {
    authState.menuOpen = false;
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      });
    } catch (_) {}
    try {
      if (authState.user && authState.user.sub && root.sessionStorage) {
        root.sessionStorage.removeItem('indepth:synced:' + hashSub(authState.user.sub));
      }
    } catch (_) {}
    authState.authenticated = false;
    authState.user = null;
    authState.syncStatus = 'idle';
    authState.lastSyncedAt = null;
    renderAllSlots();
    showToast('Signed out — local progress stays saved in this browser');
  }

  async function syncNow() {
    if (!authState.authenticated) {
      signIn();
      return;
    }
    if (!authState.dbConfigured) {
      showToast('Cloud database is not configured yet — progress stays saved locally.');
      return;
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    dirtyCourses.clear();
    dirtyMeta = false;
    var res = await pushProgress('merge', COURSES);
    if (res) {
      showToast('Progress synced to cloud');
    } else {
      showToast('Sync failed — progress remains saved locally');
    }
  }

  function getSyncStatusLabel() {
    if (!authState.dbConfigured) return 'Saved locally (DB unconfigured)';
    if (authState.syncStatus === 'syncing') return 'Syncing…';
    if (authState.syncStatus === 'error') return 'Sync issue (saved locally)';
    if (authState.syncStatus === 'synced') {
      var rel = formatRelativeTime(authState.lastSyncedAt);
      return rel ? 'Synced ' + rel : 'Synced';
    }
    return 'Ready to sync';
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

    if (!authState.loaded || !authState.available) {
      slot.innerHTML = '';
      return;
    }

    if (!authState.authenticated || !authState.user) {
      slot.innerHTML =
        '<button type="button" class="auth-btn" data-auth-action="signin" aria-label="Sign in with VedGupta SSO (optional)" title="Optional sign in to sync progress across devices">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>' +
            '<polyline points="10 17 15 12 10 7"/>' +
            '<line x1="15" y1="12" x2="3" y2="12"/>' +
          '</svg>' +
          '<span class="auth-btn__label">Sign in</span>' +
        '</button>';
      return;
    }

    var dotClass = 'auth-sync-dot';
    if (authState.syncStatus === 'syncing') dotClass += ' is-syncing';
    else if (authState.syncStatus === 'synced') dotClass += ' is-synced';
    else if (authState.syncStatus === 'error') dotClass += ' is-error';

    var user = authState.user;
    var shortName = escapeHtml(getShortName(user));
    var fullName = escapeHtml(user.name || 'Signed in');
    var email = escapeHtml(user.email || '');
    var statusLabel = escapeHtml(getSyncStatusLabel());

    slot.innerHTML =
      '<div class="auth-dropdown">' +
        '<button type="button" class="auth-user-btn" data-auth-action="toggle-menu" aria-haspopup="menu" aria-expanded="' + (authState.menuOpen ? 'true' : 'false') + '" title="' + fullName + ' · ' + statusLabel + '">' +
          renderAvatarHtml(user) +
          '<span class="auth-user-btn__name">' + shortName + '</span>' +
          '<span class="' + dotClass + '" aria-hidden="true"></span>' +
        '</button>' +
        '<div class="auth-menu" role="menu" aria-label="Account menu"' + (authState.menuOpen ? '' : ' hidden') + '>' +
          '<div class="auth-menu__header">' +
            '<div class="auth-menu__name">' + fullName + '</div>' +
            (email ? '<div class="auth-menu__email">' + email + '</div>' : '') +
            '<div class="auth-menu__status"><span class="' + dotClass + '" aria-hidden="true"></span><span>' + statusLabel + '</span></div>' +
          '</div>' +
          '<button type="button" class="auth-menu__item" role="menuitem" data-auth-action="sync-now">' +
            '<span>Sync progress now</span>' +
          '</button>' +
          '<button type="button" class="auth-menu__item auth-menu__item--danger" role="menuitem" data-auth-action="signout">' +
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

  function renderPortalInlineSlots() {
    var nodes = document.querySelectorAll('[data-auth-portal-sync]');
    if (!nodes.length) return;
    nodes.forEach(function (el) {
      if (!authState.loaded || !authState.available) {
        el.innerHTML = '';
        return;
      }
      if (!authState.authenticated || !authState.user) {
        el.innerHTML =
          '<button type="button" class="btn btn--primary" data-auth-action="signin">' +
            '<span>Sign in to sync</span>' +
          '</button>';
        return;
      }
      var dotClass = 'auth-sync-dot';
      if (authState.syncStatus === 'syncing') dotClass += ' is-syncing';
      else if (authState.syncStatus === 'synced') dotClass += ' is-synced';
      else if (authState.syncStatus === 'error') dotClass += ' is-error';

      el.innerHTML =
        '<div class="auth-sync-pill">' +
          '<span class="' + dotClass + '" aria-hidden="true"></span>' +
          '<span>' + escapeHtml(getShortName(authState.user)) + ' · ' + escapeHtml(getSyncStatusLabel()) + '</span>' +
          '<button type="button" class="auth-sync-pill__btn" data-auth-action="sync-now">Sync</button>' +
        '</div>';
    });
  }

  function renderDashboardSlots() {
    var nodes = document.querySelectorAll('[data-auth-dashboard-sync]');
    if (!nodes.length) return;
    nodes.forEach(function (el) {
      if (!authState.loaded || !authState.available) {
        el.innerHTML = '';
        el.hidden = true;
        return;
      }
      el.hidden = false;
      if (!authState.authenticated || !authState.user) {
        el.innerHTML =
          '<div class="auth-sync-card__body">' +
            '<div>' +
              '<div class="auth-sync-card__title">Optional Cloud Sync (VedGupta SSO)</div>' +
              '<p class="auth-sync-card__desc">Progress is always saved locally in your browser. Sign in optionally to sync across devices — auto-approved immediately.</p>' +
            '</div>' +
            '<button type="button" class="eco-btn eco-btn--primary" data-auth-action="signin">Sign in with VedGupta SSO</button>' +
          '</div>';
        return;
      }

      var dotClass = 'auth-sync-dot';
      if (authState.syncStatus === 'syncing') dotClass += ' is-syncing';
      else if (authState.syncStatus === 'synced') dotClass += ' is-synced';
      else if (authState.syncStatus === 'error') dotClass += ' is-error';

      el.innerHTML =
        '<div class="auth-sync-card__body">' +
          '<div>' +
            '<div class="auth-sync-card__title">' +
              '<span class="' + dotClass + '" aria-hidden="true"></span>' +
              '<span>Cloud Sync Active · ' + escapeHtml(authState.user.name || 'Signed in') + '</span>' +
            '</div>' +
            '<p class="auth-sync-card__desc">' +
              (authState.user.email ? escapeHtml(authState.user.email) + ' · ' : '') +
              escapeHtml(getSyncStatusLabel()) +
            '</p>' +
          '</div>' +
          '<div class="auth-sync-card__actions">' +
            '<button type="button" class="eco-btn eco-btn--sm eco-btn--primary" data-auth-action="sync-now">Sync now</button>' +
            '<button type="button" class="eco-btn eco-btn--sm" data-auth-action="signout">Sign out</button>' +
          '</div>' +
        '</div>';
    });
  }

  function renderAllSlots() {
    renderTopbarSlot();
    renderPortalInlineSlots();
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
        if (errParam === 'not_configured') {
          showToast('Cloud sync is not configured yet — your progress is saved locally.');
        } else {
          showToast('Sign-in was not completed — your progress stays saved locally.');
        }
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
        } else if (action === 'sync-now') {
          authState.menuOpen = false;
          syncNow();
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

    try {
      var res = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' }
      });
      var ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
      if (!res.ok || ct.indexOf('application/json') === -1) {
        authState.loaded = true;
        authState.available = false;
        renderAllSlots();
        return;
      }
      var data = await res.json();
      authState.loaded = true;
      authState.available = true;
      authState.configured = Boolean(data.configured);
      authState.dbConfigured = Boolean(data.dbConfigured);
      authState.authenticated = Boolean(data.authenticated && data.user);
      authState.user = data.user || null;
      authState.syncStatus = authState.dbConfigured ? 'idle' : 'local';
      renderAllSlots();

      if (authState.authenticated && authState.dbConfigured) {
        var sessionSyncKey = 'indepth:synced:' + hashSub(authState.user.sub);
        var alreadySynced = false;
        try {
          alreadySynced = root.sessionStorage && root.sessionStorage.getItem(sessionSyncKey) === '1';
        } catch (_) {}

        if (justSignedIn || !alreadySynced) {
          var pushed = await pushProgress('merge', COURSES);
          if (pushed) {
            try {
              if (root.sessionStorage) root.sessionStorage.setItem(sessionSyncKey, '1');
            } catch (_) {}
            if (justSignedIn) {
              showToast('Signed in — progress synced across devices');
            }
          }
        } else {
          await pullAndHydrate();
        }
      } else if (justSignedIn) {
        showToast('Signed in as ' + getShortName(authState.user));
      }
    } catch (_) {
      authState.loaded = true;
      authState.available = false;
      renderAllSlots();
    }
  }

  var api = {
    init: init,
    refreshSlots: renderAllSlots,
    syncNow: syncNow,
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

/**
 * In-Depth Engineering Series - Unified Storage Key Schema & Helpers
 * Namespaces all localStorage / sessionStorage keys under `indepth:*` so all
 * 4 courses coexist cleanly on `in-depth.vedgupta.in`, with legacy import support.
 */
(function (root) {
  'use strict';

  var GLOBAL_KEYS = {
    THEME: 'indepth:theme',
    CONSENT: 'indepth:consent',
    SIM_SFX: 'indepth:sim:sfx',
    SIM_VOICE: 'indepth:sim:voice',
    VISITOR_ID: 'indepth:visitor-id',
    FIRST_SEEN: 'indepth:first-seen',
    VISIT_COUNT: 'indepth:visit-count',
    SESSION_COUNTED: 'indepth:session-counted',
    SESSION_ID: 'indepth:session-id',
    LAST_ACTIVE: 'indepth:last-active'
  };

  function getCourseId(courseId) {
    if (courseId) return String(courseId);
    if (root.COURSE && root.COURSE.id) return String(root.COURSE.id);
    return 'system-design';
  }

  function coursePrefix(courseId) {
    return 'indepth:' + getCourseId(courseId) + ':';
  }

  function progressKey(courseId) {
    return coursePrefix(courseId) + 'progress-v2';
  }

  function codelabPrefix(courseId) {
    return coursePrefix(courseId) + 'codelab:';
  }

  function codelabKey(id, courseId) {
    return codelabPrefix(courseId) + String(id || '');
  }

  function sandboxBoardsKey(courseId) {
    return coursePrefix(courseId) + 'sandbox:boards';
  }

  function feedbackKey(slug, courseId) {
    return coursePrefix(courseId) + 'feedback:' + String(slug || '');
  }

  function sqlKey(name) {
    return 'indepth:sql:' + String(name || '');
  }

  var SQL_KEYS = {
    ENGINE_MODE: 'indepth:sql:engine-mode',
    SOLVED_CHALLENGES: 'indepth:sql:solved-challenges',
    PG_MASTERY: 'indepth:sql:pg-mastery',
    PG_LAB_DRAFTS: 'indepth:sql:pg-lab-drafts',
    STUDIO_FILES: 'indepth:sql:studio:files',
    STUDIO_ACTIVE_FILE: 'indepth:sql:studio:active-file',
    STUDIO_CUSTOM_DBS: 'indepth:sql:studio:custom-dbs',
    STUDIO_ACTIVE_DB: 'indepth:sql:studio:active-db',
    STUDIO_EDITOR_HEIGHT: 'indepth:sql:studio:editor-height'
  };

  function getLocal(key, fallback) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return fallback;
      var val = localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function setLocal(key, value) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return false;
      localStorage.setItem(key, String(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  function removeLocal(key) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return false;
      localStorage.removeItem(key);
      return true;
    } catch (_) {
      return false;
    }
  }

  function getJSON(key, fallback) {
    var raw = getLocal(key, null);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function setJSON(key, value) {
    try {
      return setLocal(key, JSON.stringify(value));
    } catch (_) {
      return false;
    }
  }

  function getSession(key, fallback) {
    try {
      if (typeof sessionStorage === 'undefined' || !sessionStorage) return fallback;
      var val = sessionStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function setSession(key, value) {
    try {
      if (typeof sessionStorage === 'undefined' || !sessionStorage) return false;
      sessionStorage.setItem(key, String(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  function emitProgressChanged(detail) {
    try {
      if (!root.__INDEPTH_HYDRATING__ && typeof root.dispatchEvent === 'function' && typeof root.CustomEvent === 'function') {
        root.dispatchEvent(new root.CustomEvent('indepth:progress-changed', { detail: detail }));
      }
    } catch (_) {}
  }

  function recordLastActive(entry) {
    if (!entry || !entry.slug) return false;
    var payload = {
      course: getCourseId(entry.course),
      slug: String(entry.slug),
      title: String(entry.title || entry.slug),
      ts: Date.now()
    };
    var ok = setJSON(GLOBAL_KEYS.LAST_ACTIVE, payload);
    if (ok) {
      emitProgressChanged({ lastActiveOnly: true, priority: 'passive' });
    }
    return ok;
  }

  function getLastActive() {
    return getJSON(GLOBAL_KEYS.LAST_ACTIVE, null);
  }

  /**
   * Normalizes a legacy `sd-progress-v2` / `sd-progress` / array payload
   * into a v2 progress object suitable for merging into `indepth:<course>:progress-v2`.
   */
  function normalizeProgressPayload(raw) {
    if (!raw) return null;
    if (Array.isArray(raw)) {
      return { version: 2, completed: raw.filter(function (x) { return typeof x === 'string'; }) };
    }
    if (typeof raw !== 'object') return null;
    if (raw.progress && typeof raw.progress === 'object') {
      return normalizeProgressPayload(raw.progress);
    }
    if (Array.isArray(raw.completed) || raw.quizzes || raw.srs || raw.streak || raw.lastVisited) {
      return raw;
    }
    return null;
  }

  function mergeProgressObjects(existing, incoming) {
    var base = (existing && typeof existing === 'object') ? Object.assign({}, existing) : {};
    var inc = (incoming && typeof incoming === 'object') ? incoming : {};
    var completedSet = new Set(Array.isArray(base.completed) ? base.completed : []);
    if (Array.isArray(inc.completed)) {
      inc.completed.forEach(function (slug) {
        if (typeof slug === 'string' && slug) completedSet.add(slug);
      });
    }
    base.version = 2;
    base.completed = Array.from(completedSet);
    if (inc.quizzes && typeof inc.quizzes === 'object') {
      base.quizzes = Object.assign({}, base.quizzes || {}, inc.quizzes);
    }
    if (inc.srs && typeof inc.srs === 'object') {
      base.srs = Object.assign({}, base.srs || {}, inc.srs);
    }
    if (inc.bookmarks && Array.isArray(inc.bookmarks)) {
      var bmSet = new Set(Array.isArray(base.bookmarks) ? base.bookmarks : []);
      inc.bookmarks.forEach(function (b) { bmSet.add(b); });
      base.bookmarks = Array.from(bmSet);
    }
    if (inc.notes && typeof inc.notes === 'object') {
      base.notes = Object.assign({}, base.notes || {}, inc.notes);
    }
    if (inc.lastVisited && !base.lastVisited) {
      base.lastVisited = inc.lastVisited;
    }
    if (inc.streak && (!base.streak || (inc.streak.current || 0) > (base.streak.current || 0))) {
      base.streak = inc.streak;
    }
    return base;
  }

  /**
   * Imports either:
   *  - Multi-course export: `{ schema: 'indepth-progress-v1', courses: { sql: {...}, dsa: {...} } }`
   *  - Single-course export: `{ schema: 'indepth-progress-v1', course: 'sql', progress: {...} }`
   *  - Legacy `sd-progress-v2` / `sd-progress` JSON
   */
  function importProgressJSON(jsonOrObject, targetCourseId) {
    var parsed = typeof jsonOrObject === 'string' ? JSON.parse(jsonOrObject) : jsonOrObject;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid progress JSON');
    }
    var importedCourses = [];
    if (parsed.courses && typeof parsed.courses === 'object') {
      Object.keys(parsed.courses).forEach(function (cid) {
        var norm = normalizeProgressPayload(parsed.courses[cid]);
        if (!norm) return;
        var key = progressKey(cid);
        var merged = mergeProgressObjects(getJSON(key, {}), norm);
        setJSON(key, merged);
        importedCourses.push(cid);
      });
      if (importedCourses.length) {
        emitProgressChanged({ courses: importedCourses, mode: 'merge' });
      }
      return { courses: importedCourses };
    }

    var cid = parsed.course || getCourseId(targetCourseId);
    var normSingle = normalizeProgressPayload(parsed);
    if (!normSingle) {
      throw new Error('Unrecognized progress payload format');
    }
    var singleKey = progressKey(cid);
    var mergedSingle = mergeProgressObjects(getJSON(singleKey, {}), normSingle);
    setJSON(singleKey, mergedSingle);
    importedCourses.push(cid);
    emitProgressChanged({ courses: importedCourses, mode: 'merge' });
    return { courses: importedCourses, progress: mergedSingle };
  }

  function exportProgressJSON(courseId) {
    if (courseId) {
      return {
        schema: 'indepth-progress-v1',
        exportedAt: new Date().toISOString(),
        course: getCourseId(courseId),
        progress: getJSON(progressKey(courseId), {})
      };
    }
    var all = {};
    var list = (root.IN_DEPTH_COURSES || []).map(function (c) { return c.id; });
    if (!list.length) list = ['system-design', 'dsa', 'sql', 'cmdline'];
    list.forEach(function (cid) {
      var data = getJSON(progressKey(cid), null);
      if (data) all[cid] = data;
    });
    return {
      schema: 'indepth-progress-v1',
      exportedAt: new Date().toISOString(),
      courses: all
    };
  }

  var api = {
    KEYS: GLOBAL_KEYS,
    SQL_KEYS: SQL_KEYS,
    getCourseId: getCourseId,
    coursePrefix: coursePrefix,
    progressKey: progressKey,
    codelabPrefix: codelabPrefix,
    codelabKey: codelabKey,
    sandboxBoardsKey: sandboxBoardsKey,
    feedbackKey: feedbackKey,
    sqlKey: sqlKey,
    get: getLocal,
    set: setLocal,
    remove: removeLocal,
    getJSON: getJSON,
    setJSON: setJSON,
    getSession: getSession,
    setSession: setSession,
    recordLastActive: recordLastActive,
    getLastActive: getLastActive,
    importProgressJSON: importProgressJSON,
    exportProgressJSON: exportProgressJSON
  };

  root.InDepthStorage = api;
  root.StorageKeys = api;
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));

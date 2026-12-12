/**
 * In-Depth Engineering Series - Course Context & Base-Path URL Helpers
 * Loaded synchronously in <head> right after inline `window.COURSE = { ... }`.
 * Works identically in browsers, Web Workers, and Node VM SSR.
 */
(function (root) {
  'use strict';

  var COURSES_CATALOG = [
    {
      id: 'system-design',
      slug: 'system-design',
      basePath: '/system-design',
      title: 'System Design In Depth',
      shortTitle: 'System Design',
      badge: 'SD',
      runtimeBadge: 'Node/JS Sandbox'
    },
    {
      id: 'dsa',
      slug: 'dsa',
      basePath: '/dsa',
      title: 'DSA In Depth',
      shortTitle: 'DSA',
      badge: 'DSA',
      runtimeBadge: 'Visualizers + KaTeX'
    },
    {
      id: 'sql',
      slug: 'sql',
      basePath: '/sql',
      title: 'SQL & Database Internals In Depth',
      shortTitle: 'SQL',
      badge: 'SQL',
      runtimeBadge: 'PostgreSQL 18 + SQLite'
    },
    {
      id: 'cmdline',
      slug: 'cmdline',
      basePath: '/cmdline',
      title: 'Command Line In Depth',
      shortTitle: 'Command Line',
      badge: 'CLI',
      runtimeBadge: 'Real Linux Kernel'
    }
  ];

  function normalizeBasePath(bp) {
    if (!bp || bp === '/') return '';
    var s = String(bp).trim();
    if (!s.startsWith('/')) s = '/' + s;
    return s.replace(/\/+$/, '');
  }

  function normalizeSubpath(subpath) {
    if (!subpath) return '/';
    var s = String(subpath);
    if (!s.startsWith('/')) s = '/' + s;
    return s;
  }

  function inferCourseFromLocation() {
    try {
      var pathname = root.location && root.location.pathname ? root.location.pathname : '';
      for (var i = 0; i < COURSES_CATALOG.length; i++) {
        var c = COURSES_CATALOG[i];
        if (pathname === c.basePath || pathname.indexOf(c.basePath + '/') === 0) {
          return c.id;
        }
      }
    } catch (_) {}
    return 'system-design';
  }

  var existing = (root.COURSE && typeof root.COURSE === 'object') ? root.COURSE : {};
  var id = existing.id || inferCourseFromLocation();
  var catalogMatch = COURSES_CATALOG.find(function (c) { return c.id === id; }) || COURSES_CATALOG[0];
  var basePath = typeof existing.basePath === 'string'
    ? normalizeBasePath(existing.basePath)
    : catalogMatch.basePath;
  var sharedPath = normalizeBasePath(existing.sharedPath || '/shared');
  var mediaBase = String(existing.mediaBase || 'https://media.in-depth.vedgupta.in').replace(/\/+$/, '');

  var COURSE = Object.assign({
    id: id,
    slug: existing.slug || id,
    title: existing.title || catalogMatch.title,
    shortTitle: existing.shortTitle || catalogMatch.shortTitle,
    basePath: basePath,
    sharedPath: sharedPath,
    mediaBase: mediaBase,
    storagePrefix: existing.storagePrefix || ('indepth:' + id + ':'),
    gaId: existing.gaId || 'G-SZ26BQZCQ7',
    features: existing.features || {},
    hubs: existing.hubs || ['roadmap', 'challenges', 'sandbox', 'dashboard', 'glossary', 'projects']
  }, existing, {
    basePath: basePath,
    sharedPath: sharedPath,
    mediaBase: mediaBase
  });

  function isExternalOrHash(url) {
    return /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(String(url || ''));
  }

  function courseUrl(subpath) {
    if (!subpath || subpath === '/') {
      return (COURSE.basePath || '') + '/';
    }
    var s = String(subpath);
    if (isExternalOrHash(s)) return s;
    var norm = normalizeSubpath(s);
    if (COURSE.basePath) {
      if (norm === COURSE.basePath || norm.indexOf(COURSE.basePath + '/') === 0) {
        return norm;
      }
      return COURSE.basePath + norm;
    }
    return norm;
  }

  function sharedUrl(subpath) {
    if (!subpath) return COURSE.sharedPath + '/';
    var s = String(subpath);
    if (isExternalOrHash(s)) return s;
    var norm = normalizeSubpath(s);
    if (COURSE.sharedPath && (norm === COURSE.sharedPath || norm.indexOf(COURSE.sharedPath + '/') === 0)) {
      return norm;
    }
    return COURSE.sharedPath + norm;
  }

  function mediaUrl(subpath) {
    if (!subpath) return COURSE.mediaBase;
    var s = String(subpath);
    if (isExternalOrHash(s)) return s;
    return COURSE.mediaBase + normalizeSubpath(s);
  }

  function stripBasePath(pathname) {
    var p = String(pathname || '/');
    var qIdx = p.indexOf('?');
    var hIdx = p.indexOf('#');
    var cut = p.length;
    if (qIdx !== -1 && qIdx < cut) cut = qIdx;
    if (hIdx !== -1 && hIdx < cut) cut = hIdx;
    var suffix = p.slice(cut);
    var pathOnly = p.slice(0, cut) || '/';

    if (COURSE.basePath) {
      if (pathOnly === COURSE.basePath) {
        return '/' + suffix;
      }
      if (pathOnly.indexOf(COURSE.basePath + '/') === 0) {
        var stripped = pathOnly.slice(COURSE.basePath.length);
        return (stripped || '/') + suffix;
      }
    }
    return pathOnly + suffix;
  }

  root.COURSE = COURSE;
  root.IN_DEPTH_COURSES = COURSES_CATALOG;
  root.courseUrl = courseUrl;
  root.sharedUrl = sharedUrl;
  root.mediaUrl = mediaUrl;
  root.stripBasePath = stripBasePath;
  root.CourseContext = {
    COURSE: COURSE,
    COURSES: COURSES_CATALOG,
    courseUrl: courseUrl,
    sharedUrl: sharedUrl,
    mediaUrl: mediaUrl,
    stripBasePath: stripBasePath
  };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));

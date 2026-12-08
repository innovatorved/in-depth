/**
 * In-Depth Engineering Series — Sidebar, Topbar Course Switcher & Footer Links
 */
(function (root) {
  'use strict';

  var LEGACY_COURSE_HOST_RE = /^(system-design|dsa|sql|cmdline)-in-depth\.vedgupta\.in$/i;

  function getCourses() {
    return (root.IN_DEPTH_COURSES && root.IN_DEPTH_COURSES.length)
      ? root.IN_DEPTH_COURSES
      : [
          { id: 'system-design', basePath: '/system-design', title: 'System Design In Depth', shortTitle: 'System Design', runtimeBadge: 'Node/JS Sandbox' },
          { id: 'dsa', basePath: '/dsa', title: 'DSA In Depth', shortTitle: 'DSA', runtimeBadge: 'Visualizers + KaTeX' },
          { id: 'sql', basePath: '/sql', title: 'SQL & Database Internals In Depth', shortTitle: 'SQL', runtimeBadge: 'PostgreSQL 18 + SQLite' },
          { id: 'cmdline', basePath: '/cmdline', title: 'Command Line In Depth', shortTitle: 'Command Line', runtimeBadge: 'Real Linux Kernel' }
        ];
  }

  function initCourseSwitcher() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('course-switcher-dropdown')) return;

    var mountTarget = document.getElementById('course-switcher-slot')
      || document.querySelector('.topbar__brand-wrap')
      || document.querySelector('.topbar__left');
    if (!mountTarget) return;

    var currentId = (root.COURSE && root.COURSE.id) || 'system-design';
    var courses = getCourses();
    var currentCourse = courses.find(function (c) { return c.id === currentId; }) || courses[0];

    var wrap = document.createElement('div');
    wrap.className = 'course-switcher';
    wrap.id = 'course-switcher-dropdown';
    wrap.style.cssText = 'position:relative;display:inline-flex;align-items:center;margin-left:6px;';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'course-switcher__btn';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Switch course');
    btn.style.cssText = 'display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:6px;border:1px solid var(--border, rgba(128,128,128,0.28));background:var(--surface, transparent);color:var(--text, inherit);font-size:12px;font-weight:600;cursor:pointer;line-height:1.2;white-space:nowrap;';
    btn.innerHTML = '<span>' + currentCourse.shortTitle + '</span><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';

    var menu = document.createElement('div');
    menu.className = 'course-switcher__menu';
    menu.setAttribute('role', 'menu');
    menu.style.cssText = 'display:none;position:absolute;top:calc(100% + 6px);left:0;min-width:230px;padding:6px;border-radius:10px;border:1px solid var(--border, rgba(128,128,128,0.28));background:var(--bg-elevated, var(--bg, #ffffff));box-shadow:0 12px 32px rgba(0,0,0,0.18);z-index:1200;';

    var itemsHtml = courses.map(function (c) {
      var active = c.id === currentId;
      return '<a role="menuitem" href="' + c.basePath + '/" class="course-switcher__item' + (active ? ' is-active' : '') + '" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:7px;text-decoration:none;color:var(--text, inherit);font-size:13px;font-weight:' + (active ? '600' : '500') + ';' + (active ? 'background:var(--surface-hover, rgba(128,128,128,0.12));' : '') + '">'
        + '<span>' + c.shortTitle + '</span>'
        + '<span style="font-size:10px;opacity:0.65;font-family:var(--font-mono, monospace);">' + (active ? 'Current' : c.runtimeBadge) + '</span>'
        + '</a>';
    }).join('');

    itemsHtml += '<div style="height:1px;background:var(--border, rgba(128,128,128,0.2));margin:6px 4px;"></div>';
    itemsHtml += '<a role="menuitem" href="/" class="course-switcher__item course-switcher__all" style="display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-radius:7px;text-decoration:none;color:var(--text, inherit);font-size:12px;font-weight:600;">'
      + '<span>All Courses (Home)</span><span aria-hidden="true">→</span></a>';

    menu.innerHTML = itemsHtml;
    wrap.appendChild(btn);
    wrap.appendChild(menu);

    function setOpen(open) {
      menu.style.display = open ? 'block' : 'none';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(menu.style.display !== 'block');
    });

    document.addEventListener('click', function (e) {
      if (!wrap.contains(e.target)) setOpen(false);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') setOpen(false);
    });

    var brand = mountTarget.querySelector('.topbar__brand');
    if (brand && brand.parentNode === mountTarget) {
      brand.insertAdjacentElement('afterend', wrap);
    } else {
      mountTarget.appendChild(wrap);
    }
  }

  function normalizeFooterFamilyLinks() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('footer a[href*="vedgupta.in"]').forEach(function (a) {
      try {
        var u = new URL(a.getAttribute('href'), root.location ? root.location.origin : 'https://in-depth.vedgupta.in');
        var m = u.hostname.match(LEGACY_COURSE_HOST_RE);
        if (m) {
          a.setAttribute('href', '/' + m[1].toLowerCase() + '/');
          a.removeAttribute('target');
          a.removeAttribute('rel');
        }
      } catch (_) {}
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        initCourseSwitcher();
        normalizeFooterFamilyLinks();
      });
    } else {
      initCourseSwitcher();
      normalizeFooterFamilyLinks();
    }
  }

  root.Sidebar = {
    toggle: function () {
      var btn = typeof document !== 'undefined' && document.getElementById('hamburger-btn');
      if (btn) btn.click();
    },
    initCourseSwitcher: initCourseSwitcher,
    normalizeFooterFamilyLinks: normalizeFooterFamilyLinks
  };
})(typeof window !== 'undefined' ? window : globalThis);

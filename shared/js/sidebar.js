/**
 * In-Depth Engineering Series - Sidebar, Topbar Course Switcher & Footer Links
 */
(function (root) {
  'use strict';

  var LEGACY_COURSE_HOST_RE = /^(system-design|dsa|sql|cmdline)-in-depth\.vedgupta\.in$/i;

  function getCourses() {
    return (root.IN_DEPTH_COURSES && root.IN_DEPTH_COURSES.length)
      ? root.IN_DEPTH_COURSES
      : [
          { id: 'system-design', basePath: '/system-design', title: 'System Design In Depth', shortTitle: 'System Design', badge: 'SD', runtimeBadge: 'Node/JS Sandbox' },
          { id: 'dsa', basePath: '/dsa', title: 'DSA In Depth', shortTitle: 'DSA', badge: 'DS', runtimeBadge: 'Visualizers + KaTeX' },
          { id: 'sql', basePath: '/sql', title: 'SQL & Database Internals In Depth', shortTitle: 'SQL', badge: 'SQ', runtimeBadge: 'PostgreSQL 18 + SQLite' },
          { id: 'cmdline', basePath: '/cmdline', title: 'Command Line In Depth', shortTitle: 'Command Line', badge: 'SH', runtimeBadge: 'Real Linux Kernel' }
        ];
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initCourseSwitcher() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('course-switcher-dropdown')) return;

    var mountTarget = document.getElementById('course-switcher-slot')
      || document.querySelector('.topbar__left')
      || document.querySelector('.topbar');
    if (!mountTarget) return;

    var currentId = (root.COURSE && root.COURSE.id) || 'system-design';
    var courses = getCourses();
    var currentCourse = courses.find(function (c) { return c.id === currentId; }) || courses[0];

    var wrap = document.createElement('div');
    wrap.className = 'course-switcher';
    wrap.id = 'course-switcher-dropdown';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'course-switcher__btn';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Switch course (current: ' + currentCourse.shortTitle + ')');
    btn.innerHTML =
      '<span class="course-switcher__label">Courses</span>' +
      '<svg class="course-switcher__chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';

    var menu = document.createElement('div');
    menu.className = 'course-switcher__menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'In-Depth Engineering Series courses');

    var checkSvg = '<svg class="course-switcher__check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

    var itemsHtml = '<div class="course-switcher__header">Switch Course</div>';
    itemsHtml += courses.map(function (c) {
      var active = c.id === currentId;
      return '<a role="menuitem" href="' + escapeHtml(c.basePath) + '/" class="course-switcher__item' + (active ? ' is-active' : '') + '"' + (active ? ' aria-current="page"' : '') + '>' +
        '<span class="course-switcher__item-main">' +
          '<span class="course-switcher__item-title">' + escapeHtml(c.shortTitle) + '</span>' +
          '<span class="course-switcher__item-meta">' + escapeHtml(c.runtimeBadge) + '</span>' +
        '</span>' +
        (active ? checkSvg : '<span class="course-switcher__item-arrow" aria-hidden="true">→</span>') +
      '</a>';
    }).join('');

    itemsHtml += '<div class="course-switcher__divider" role="separator"></div>';
    itemsHtml += '<a role="menuitem" href="/" class="course-switcher__item course-switcher__all">' +
      '<span class="course-switcher__item-title">All Courses</span>' +
      '<span class="course-switcher__item-arrow" aria-hidden="true">↗</span>' +
    '</a>';

    menu.innerHTML = itemsHtml;
    wrap.appendChild(btn);
    wrap.appendChild(menu);

    function setOpen(open, restoreFocus) {
      wrap.classList.toggle('is-open', Boolean(open));
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!open && restoreFocus) btn.focus();
    }

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(!wrap.classList.contains('is-open'), false);
    });

    document.addEventListener('click', function (e) {
      if (wrap.classList.contains('is-open') && !wrap.contains(e.target)) {
        setOpen(false, false);
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && wrap.classList.contains('is-open')) {
        e.preventDefault();
        setOpen(false, true);
      }
    });

    if (mountTarget.id === 'course-switcher-slot') {
      mountTarget.appendChild(wrap);
    } else {
      var brand = mountTarget.querySelector('.topbar__brand');
      if (brand && brand.parentNode === mountTarget) {
        brand.insertAdjacentElement('afterend', wrap);
      } else {
        mountTarget.appendChild(wrap);
      }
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

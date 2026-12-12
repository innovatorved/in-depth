/**
 * Shared progress schema sanitization and deterministic merge helpers
 * matching shared/js/progress.js and portal/portal.js.
 */

export const ALLOWED_COURSES = ['system-design', 'dsa', 'sql', 'cmdline'];
export const MAX_PAYLOAD_BYTES = 1024 * 1024; // 1 MiB
export const MAX_EXTRAS_BYTES = 512 * 1024;   // 512 KiB

export function defaultProgressState() {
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

export function sanitizeProgressState(raw) {
  const clean = defaultProgressState();
  if (Array.isArray(raw)) {
    clean.completed = [...new Set(raw.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim()))];
    return clean;
  }
  if (!raw || typeof raw !== 'object') return clean;

  if (Array.isArray(raw.completed)) {
    clean.completed = [...new Set(raw.completed.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim()))];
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
      if (typeof k === 'string' && k && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        clean.timeOnUnit[k] = v;
      }
    }
  }
  if (raw.quiz && typeof raw.quiz === 'object' && !Array.isArray(raw.quiz)) {
    for (const [k, v] of Object.entries(raw.quiz)) {
      if (typeof k === 'string' && k && v && typeof v === 'object' && !Array.isArray(v)) {
        clean.quiz[k] = {
          attempts: typeof v.attempts === 'number' && Number.isFinite(v.attempts) && v.attempts >= 0 ? Math.round(v.attempts) : 0,
          correct: Boolean(v.correct),
          lastAt: typeof v.lastAt === 'string' ? v.lastAt : null
        };
      }
    }
  }
  if (raw.srs && typeof raw.srs === 'object' && !Array.isArray(raw.srs)) {
    for (const [k, v] of Object.entries(raw.srs)) {
      if (typeof k === 'string' && k && v && typeof v === 'object' && !Array.isArray(v)) {
        clean.srs[k] = { ...v };
      }
    }
  }
  if (raw.streak && typeof raw.streak === 'object' && !Array.isArray(raw.streak)) {
    clean.streak = {
      current: typeof raw.streak.current === 'number' && Number.isFinite(raw.streak.current) && raw.streak.current >= 0 ? Math.round(raw.streak.current) : 0,
      longest: typeof raw.streak.longest === 'number' && Number.isFinite(raw.streak.longest) && raw.streak.longest >= 0 ? Math.round(raw.streak.longest) : 0,
      lastActiveDay: typeof raw.streak.lastActiveDay === 'string' ? raw.streak.lastActiveDay : null
    };
  }
  if (raw.notes && typeof raw.notes === 'object' && !Array.isArray(raw.notes)) {
    for (const [k, v] of Object.entries(raw.notes)) {
      if (typeof k === 'string' && k && typeof v === 'string') {
        clean.notes[k] = v;
      }
    }
  }
  if (Array.isArray(raw.bookmarks)) {
    clean.bookmarks = [...new Set(raw.bookmarks.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim()))];
  }
  if (raw.builds && typeof raw.builds === 'object' && !Array.isArray(raw.builds)) {
    for (const [k, v] of Object.entries(raw.builds)) {
      if (typeof k === 'string' && k && v && typeof v === 'object' && !Array.isArray(v)) {
        clean.builds[k] = {
          completedSteps: Array.isArray(v.completedSteps)
            ? [...new Set(v.completedSteps.filter((s) => typeof s === 'string' || typeof s === 'number'))]
            : [],
          completed: Boolean(v.completed),
          updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : null
        };
      }
    }
  }

  return clean;
}

function pickLaterIso(a, b) {
  if (!a) return b || null;
  if (!b) return a || null;
  return String(a) >= String(b) ? a : b;
}

function pickNewerSrsCard(a, b) {
  if (!a) return b;
  if (!b) return a;
  const aReviewed = a.lastReviewed || a.updatedAt || '';
  const bReviewed = b.lastReviewed || b.updatedAt || '';
  if (aReviewed !== bReviewed) {
    return bReviewed > aReviewed ? b : a;
  }
  const aDue = a.dueAt || '';
  const bDue = b.dueAt || '';
  if (aDue !== bDue) {
    return bDue > aDue ? b : a;
  }
  return (b.repetition || 0) >= (a.repetition || 0) ? b : a;
}

export function mergeProgressStates(existing, incoming) {
  const a = sanitizeProgressState(existing);
  const b = sanitizeProgressState(incoming);

  const timeOnUnit = { ...a.timeOnUnit };
  for (const [k, v] of Object.entries(b.timeOnUnit)) {
    timeOnUnit[k] = Math.max(timeOnUnit[k] || 0, v);
  }

  const quiz = { ...a.quiz };
  for (const [k, v] of Object.entries(b.quiz)) {
    const prev = quiz[k];
    if (!prev) {
      quiz[k] = v;
    } else {
      quiz[k] = {
        attempts: Math.max(prev.attempts || 0, v.attempts || 0),
        correct: Boolean(prev.correct || v.correct),
        lastAt: pickLaterIso(prev.lastAt, v.lastAt)
      };
    }
  }

  const srs = { ...a.srs };
  for (const [k, v] of Object.entries(b.srs)) {
    srs[k] = pickNewerSrsCard(srs[k], v);
  }

  const builds = { ...a.builds };
  for (const [k, v] of Object.entries(b.builds)) {
    const prev = builds[k];
    if (!prev) {
      builds[k] = v;
    } else {
      builds[k] = {
        completedSteps: [...new Set([...(prev.completedSteps || []), ...(v.completedSteps || [])])],
        completed: Boolean(prev.completed || v.completed),
        updatedAt: pickLaterIso(prev.updatedAt, v.updatedAt)
      };
    }
  }

  const notes = { ...a.notes };
  for (const [k, v] of Object.entries(b.notes)) {
    if (v.trim() || !(k in notes)) {
      notes[k] = v;
    }
  }

  const startedAt =
    a.startedAt && b.startedAt
      ? a.startedAt < b.startedAt
        ? a.startedAt
        : b.startedAt
      : a.startedAt || b.startedAt;

  return {
    version: 2,
    completed: [...new Set([...a.completed, ...b.completed])],
    lastVisited: b.lastVisited || a.lastVisited,
    startedAt,
    timeOnUnit,
    quiz,
    srs,
    streak: {
      current: Math.max(a.streak.current, b.streak.current),
      longest: Math.max(a.streak.longest, b.streak.longest),
      lastActiveDay: pickLaterIso(a.streak.lastActiveDay, b.streak.lastActiveDay)
    },
    notes,
    bookmarks: [...new Set([...a.bookmarks, ...b.bookmarks])],
    builds,
    xp: Math.max(a.xp, b.xp)
  };
}

export function sanitizeLastActive(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const course = typeof raw.course === 'string' ? raw.course.trim() : '';
  const slug = typeof raw.slug === 'string' ? raw.slug.trim() : '';
  if (!ALLOWED_COURSES.includes(course) || !slug) return null;
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 200) : slug;
  const ts = typeof raw.ts === 'number' && Number.isFinite(raw.ts) && raw.ts > 0 ? Math.round(raw.ts) : Date.now();
  return { course, slug: slug.slice(0, 200), title, ts };
}

const CODELAB_KEY_RE = /^indepth:(system-design|dsa|sql|cmdline):codelab:[a-zA-Z0-9._:-]{1,120}$/;

export function isAllowedExtraKey(key) {
  if (typeof key !== 'string') return false;
  if (key === 'indepth:sql:solved-challenges' || key === 'indepth:sql:pg-mastery') {
    return true;
  }
  return CODELAB_KEY_RE.test(key);
}

export function sanitizeExtras(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean = {};
  let totalBytes = 2;
  for (const [key, val] of Object.entries(raw)) {
    if (!isAllowedExtraKey(key)) continue;
    if (val === null || val === undefined) continue;
    const strVal = typeof val === 'string' ? val : JSON.stringify(val);
    if (typeof strVal !== 'string' || strVal.length > 128 * 1024) continue;
    const entryBytes = key.length + strVal.length + 8;
    if (totalBytes + entryBytes > MAX_EXTRAS_BYTES) break;
    clean[key] = strVal;
    totalBytes += entryBytes;
  }
  return clean;
}

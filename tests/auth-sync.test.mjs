import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeCodeChallenge,
  signToken,
  verifyToken
} from '../functions/lib/crypto.js';
import {
  HINT_COOKIE_NAME,
  OAUTH_TX_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  parseCookies,
  sanitizeReturnTo
} from '../functions/lib/session.js';
import { onRequest as middlewareOnRequest } from '../functions/api/_middleware.js';
import {
  mergeProgressStates,
  sanitizeExtras,
  sanitizeLastActive,
  sanitizeProgressState
} from '../functions/lib/progress.js';
import { onRequestGet as loginGet } from '../functions/api/auth/login.js';
import { onRequestGet as callbackGet } from '../functions/api/auth/callback.js';
import { onRequestGet as meGet } from '../functions/api/auth/me.js';
import { onRequestGet as logoutGet, onRequestPost as logoutPost } from '../functions/api/auth/logout.js';
import { onRequestGet as progressGet, onRequestPost as progressPost } from '../functions/api/progress.js';

function createTestEnv(overrides = {}) {
  return {
    SSO_ISSUER: 'https://sso.vedgupta.in/api/auth',
    SSO_CLIENT_ID: 'indepth-client',
    SSO_CLIENT_SECRET: 'indepth-client-secret',
    SESSION_SECRET: 'test-session-secret-0123456789abcdef',
    TURSO_DATABASE_URL: 'libsql://indepth-test.turso.io',
    TURSO_AUTH_TOKEN: 'turso-test-token',
    ...overrides
  };
}

function extractCookieValue(setCookieHeaders, cookieName) {
  for (const header of setCookieHeaders) {
    const firstPart = header.split(';')[0];
    const eq = firstPart.indexOf('=');
    if (eq > 0 && firstPart.slice(0, eq).trim() === cookieName) {
      return decodeURIComponent(firstPart.slice(eq + 1));
    }
  }
  return null;
}

function makeTursoResult(cols, rows = []) {
  return {
    type: 'ok',
    response: {
      type: 'execute',
      result: {
        cols: cols.map((name) => ({ name })),
        rows: rows.map((row) =>
          cols.map((col) => {
            const val = row[col];
            if (val === null || val === undefined) return { type: 'null' };
            if (typeof val === 'number') {
              return Number.isInteger(val)
                ? { type: 'integer', value: String(val) }
                : { type: 'float', value: val };
            }
            return { type: 'text', value: String(val) };
          })
        ),
        affected_row_count: 1,
        last_insert_rowid: null
      }
    }
  };
}

function createFakeTurso() {
  const users = new Map();
  const progress = new Map(); // `${sub}:${course_id}` -> { data_json, updated_at }
  const meta = new Map(); // sub -> { last_active_json, extras_json, updated_at }

  function decodeArg(arg) {
    if (!arg || arg.type === 'null') return null;
    if (arg.type === 'integer' || arg.type === 'float') return Number(arg.value);
    return arg.value;
  }

  function execStatement(sql, args) {
    const cleanSql = sql.replace(/\s+/g, ' ').trim();
    const vals = (args || []).map(decodeArg);

    if (/^CREATE (TABLE|INDEX)/i.test(cleanSql)) {
      return makeTursoResult([]);
    }
    if (/^INSERT INTO users/i.test(cleanSql)) {
      const [sub, email, name, picture] = vals;
      if (!users.has(sub)) {
        users.set(sub, { sub, email, name, picture, approved: 1 });
      } else if (!/DO NOTHING/i.test(cleanSql)) {
        const cur = users.get(sub);
        users.set(sub, {
          sub,
          email: email ?? cur.email,
          name: name ?? cur.name,
          picture: picture ?? cur.picture,
          approved: 1
        });
      }
      return makeTursoResult([]);
    }
    if (/^SELECT course_id, data_json, updated_at FROM user_progress/i.test(cleanSql)) {
      const [userSub] = vals;
      const rows = [];
      for (const [key, val] of progress.entries()) {
        const [sub, courseId] = key.split(':');
        if (sub === userSub) {
          rows.push({
            course_id: courseId,
            data_json: val.data_json,
            updated_at: val.updated_at
          });
        }
      }
      return makeTursoResult(['course_id', 'data_json', 'updated_at'], rows);
    }
    if (/^SELECT last_active_json, extras_json, updated_at FROM user_meta/i.test(cleanSql)) {
      const [userSub] = vals;
      const row = meta.get(userSub);
      return makeTursoResult(
        ['last_active_json', 'extras_json', 'updated_at'],
        row ? [row] : []
      );
    }
    if (/^INSERT INTO user_progress/i.test(cleanSql)) {
      const [userSub, courseId, dataJson, updatedAt] = vals;
      progress.set(`${userSub}:${courseId}`, { data_json: dataJson, updated_at: updatedAt });
      return makeTursoResult([]);
    }
    if (/^INSERT INTO user_meta/i.test(cleanSql)) {
      const [userSub, lastActiveJson, extrasJson, updatedAt] = vals;
      meta.set(userSub, {
        last_active_json: lastActiveJson,
        extras_json: extrasJson,
        updated_at: updatedAt
      });
      return makeTursoResult([]);
    }
    throw new Error(`Unhandled SQL in fake Turso: ${cleanSql}`);
  }

  return {
    users,
    progress,
    meta,
    handlePipeline(bodyText) {
      const payload = JSON.parse(bodyText);
      const results = payload.requests.map((req) => {
        if (req.type === 'close') return { type: 'ok', response: { type: 'close' } };
        return execStatement(req.stmt.sql, req.stmt.args);
      });
      return new Response(JSON.stringify({ results }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  };
}

test('computeCodeChallenge produces deterministic RFC 7636 S256 challenge', async () => {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const expected = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  assert.equal(await computeCodeChallenge(verifier), expected);
  assert.equal(await computeCodeChallenge(verifier), expected);
});

test('signToken and verifyToken handle valid, tampered, and expired tokens', async () => {
  const secret = 'super-secret-key';
  const futureExp = Math.floor(Date.now() / 1000) + 300;
  const token = await signToken({ sub: 'user-1', exp: futureExp }, secret);

  const verified = await verifyToken(token, secret);
  assert.equal(verified.sub, 'user-1');

  const tampered = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A');
  assert.equal(await verifyToken(tampered, secret), null);
  assert.equal(await verifyToken(token, 'wrong-secret'), null);

  const expiredToken = await signToken({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) - 10 }, secret);
  assert.equal(await verifyToken(expiredToken, secret), null);
});

test('sanitizeReturnTo blocks open redirects and control characters', () => {
  assert.equal(sanitizeReturnTo('/system-design/topic/consistent-hashing/'), '/system-design/topic/consistent-hashing/');
  assert.equal(sanitizeReturnTo('/dsa/?tab=srs#top'), '/dsa/?tab=srs#top');
  assert.equal(sanitizeReturnTo('//evil.com'), '/');
  assert.equal(sanitizeReturnTo('https://evil.com/phish'), '/');
  assert.equal(sanitizeReturnTo('/\\evil.com'), '/');
  assert.equal(sanitizeReturnTo('/foo\nbar'), '/');
  assert.equal(sanitizeReturnTo(null), '/');
});

test('sanitizeProgressState and mergeProgressStates preserve union and max values', () => {
  const clean = sanitizeProgressState({
    completed: ['topic-a', 'topic-a', '', 123],
    xp: 120.4,
    streak: { current: 3, longest: 5, lastActiveDay: '2026-12-10' },
    builds: { 'b1': { completedSteps: [0, 0, 's1'], completed: false } }
  });
  assert.deepEqual(clean.completed, ['topic-a']);
  assert.equal(clean.xp, 120);
  assert.deepEqual(clean.builds.b1.completedSteps, [0, 's1']);

  const merged = mergeProgressStates(
    {
      completed: ['a', 'b'],
      bookmarks: ['bm1'],
      xp: 100,
      startedAt: '2026-12-01T00:00:00.000Z',
      lastVisited: 'a',
      timeOnUnit: { a: 45 },
      quiz: { q1: { attempts: 1, correct: false, lastAt: '2026-12-01T00:00:00Z' } },
      srs: { c1: { repetition: 1, interval: 1, lastReviewed: '2026-12-01T00:00:00Z' } },
      builds: { b1: { completedSteps: [0], completed: false, updatedAt: '2026-12-01T00:00:00Z' } },
      notes: { a: 'first note' },
      streak: { current: 2, longest: 4, lastActiveDay: '2026-12-09' }
    },
    {
      completed: ['b', 'c'],
      bookmarks: ['bm2'],
      xp: 250,
      startedAt: '2026-12-05T00:00:00.000Z',
      lastVisited: 'c',
      timeOnUnit: { a: 20, c: 90 },
      quiz: { q1: { attempts: 2, correct: true, lastAt: '2026-12-10T00:00:00Z' } },
      srs: { c1: { repetition: 2, interval: 3, lastReviewed: '2026-12-10T00:00:00Z' } },
      builds: { b1: { completedSteps: [1], completed: true, updatedAt: '2026-12-10T00:00:00Z' } },
      notes: { c: 'new note' },
      streak: { current: 5, longest: 5, lastActiveDay: '2026-12-10' }
    }
  );

  assert.deepEqual(merged.completed, ['a', 'b', 'c']);
  assert.deepEqual(merged.bookmarks, ['bm1', 'bm2']);
  assert.equal(merged.xp, 250);
  assert.equal(merged.startedAt, '2026-12-01T00:00:00.000Z');
  assert.equal(merged.lastVisited, 'c');
  assert.deepEqual(merged.timeOnUnit, { a: 45, c: 90 });
  assert.equal(merged.quiz.q1.correct, true);
  assert.equal(merged.quiz.q1.attempts, 2);
  assert.equal(merged.srs.c1.repetition, 2);
  assert.deepEqual(merged.builds.b1.completedSteps, [0, 1]);
  assert.equal(merged.builds.b1.completed, true);
  assert.deepEqual(merged.notes, { a: 'first note', c: 'new note' });
  assert.equal(merged.streak.current, 5);

  assert.equal(sanitizeLastActive({ course: 'evil', slug: 'x' }), null);
  assert.deepEqual(sanitizeLastActive({ course: 'sql', slug: 'mvcc', title: 'MVCC', ts: 1000 }), {
    course: 'sql',
    slug: 'mvcc',
    title: 'MVCC',
    ts: 1000
  });
  assert.deepEqual(
    sanitizeExtras({
      'indepth:sql:solved-challenges': '["c1"]',
      'indepth:dsa:codelab:build-1': '{"code":"ok"}',
      'evil:key': 'drop'
    }),
    {
      'indepth:sql:solved-challenges': '["c1"]',
      'indepth:dsa:codelab:build-1': '{"code":"ok"}'
    }
  );
});

test('end-to-end auth flow (login -> callback -> me -> progress GET/POST -> logout)', async () => {
  const env = createTestEnv();
  const fakeTurso = createFakeTurso();
  const originalFetch = globalThis.fetch;
  let tursoPipelineCalls = 0;

  globalThis.fetch = async (url, init = {}) => {
    const sUrl = String(url);
    if (sUrl === 'https://sso.vedgupta.in/api/auth/oauth2/token') {
      return new Response(
        JSON.stringify({
          access_token: 'sso-access-token',
          token_type: 'Bearer'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (sUrl === 'https://sso.vedgupta.in/api/auth/oauth2/userinfo') {
      return new Response(
        JSON.stringify({
          sub: 'ved-user-42',
          email: 'learner@example.com',
          name: 'Alex Learner',
          picture: 'https://sso.vedgupta.in/avatar.png'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (sUrl === 'https://indepth-test.turso.io/v2/pipeline') {
      tursoPipelineCalls += 1;
      return fakeTurso.handlePipeline(init.body);
    }
    throw new Error(`Unexpected fetch URL: ${sUrl}`);
  };

  try {
    // 1. /api/auth/me before login (also clears stale hint cookie)
    const unauthMe = await meGet({
      request: new Request('https://in-depth.vedgupta.in/api/auth/me', {
        headers: { Cookie: `${HINT_COOKIE_NAME}=1` }
      }),
      env
    });
    assert.equal(unauthMe.status, 200);
    assert.equal(extractCookieValue(unauthMe.headers.getSetCookie(), HINT_COOKIE_NAME), '');
    assert.deepEqual(await unauthMe.json(), {
      authenticated: false,
      configured: true,
      dbConfigured: true,
      user: null
    });

    // 2. /api/auth/login sets tx cookie & redirects to VedGupta SSO
    const loginRes = await loginGet({
      request: new Request('https://in-depth.vedgupta.in/api/auth/login?returnTo=%2Fsql%2F'),
      env
    });
    assert.equal(loginRes.status, 302);
    const authLocation = new URL(loginRes.headers.get('location'));
    assert.equal(authLocation.origin + authLocation.pathname, 'https://sso.vedgupta.in/api/auth/oauth2/authorize');
    assert.equal(authLocation.searchParams.get('client_id'), 'indepth-client');
    assert.equal(authLocation.searchParams.get('code_challenge_method'), 'S256');
    const state = authLocation.searchParams.get('state');
    assert.ok(state);

    const txCookieVal = extractCookieValue(loginRes.headers.getSetCookie(), OAUTH_TX_COOKIE_NAME);
    assert.ok(txCookieVal);

    // 3. /api/auth/callback exchanges code, auto-approves user in Turso, sets session cookie
    const callbackUrl = `https://in-depth.vedgupta.in/api/auth/callback?code=auth-code-123&state=${encodeURIComponent(state)}`;
    const callbackRes = await callbackGet({
      request: new Request(callbackUrl, {
        headers: { Cookie: `${OAUTH_TX_COOKIE_NAME}=${encodeURIComponent(txCookieVal)}` }
      }),
      env
    });
    assert.equal(callbackRes.status, 302);
    assert.equal(callbackRes.headers.get('location'), '/sql/?auth=signed_in');

    const sessionCookieVal = extractCookieValue(callbackRes.headers.getSetCookie(), SESSION_COOKIE_NAME);
    const hintCookieVal = extractCookieValue(callbackRes.headers.getSetCookie(), HINT_COOKIE_NAME);
    assert.ok(sessionCookieVal);
    assert.equal(hintCookieVal, '1');
    assert.equal(fakeTurso.users.get('ved-user-42')?.approved, 1);

    const sessionCookieHeader = `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionCookieVal)}`;

    // 4. /api/auth/me after login
    const authMe = await meGet({
      request: new Request('https://in-depth.vedgupta.in/api/auth/me', {
        headers: { Cookie: sessionCookieHeader }
      }),
      env
    });
    const meJson = await authMe.json();
    assert.equal(meJson.authenticated, true);
    assert.equal(meJson.user.sub, 'ved-user-42');
    assert.equal(meJson.user.name, 'Alex Learner');

    // 5. /api/progress rejects unauthenticated requests
    const unauthProg = await progressGet({
      request: new Request('https://in-depth.vedgupta.in/api/progress'),
      env
    });
    assert.equal(unauthProg.status, 401);

    // 6. /api/progress POST merge stores and merges across devices
    const post1 = await progressPost({
      request: new Request('https://in-depth.vedgupta.in/api/progress', {
        method: 'POST',
        headers: {
          Cookie: sessionCookieHeader,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          mode: 'merge',
          courses: {
            sql: { completed: ['mvcc-internals'], xp: 50 }
          },
          lastActive: { course: 'sql', slug: 'mvcc-internals', title: 'MVCC Internals', ts: 2000 },
          extras: { 'indepth:sql:solved-challenges': '["ch1"]' }
        })
      }),
      env
    });
    assert.equal(post1.status, 200);
    const post1Json = await post1.json();
    assert.deepEqual(post1Json.courses.sql.completed, ['mvcc-internals']);

    // Second merge adds another topic without losing the first
    const post2 = await progressPost({
      request: new Request('https://in-depth.vedgupta.in/api/progress', {
        method: 'POST',
        headers: {
          Cookie: sessionCookieHeader,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          mode: 'merge',
          courses: {
            sql: { completed: ['btree-pages'], xp: 100 }
          }
        })
      }),
      env
    });
    const post2Json = await post2.json();
    assert.deepEqual(post2Json.courses.sql.completed, ['mvcc-internals', 'btree-pages']);
    assert.equal(post2Json.courses.sql.xp, 100);

    // Replace mode allows explicit uncheck/removal in 1 single Turso pipeline call (no SELECTs)
    const callsBeforeReplace = tursoPipelineCalls;
    const post3 = await progressPost({
      request: new Request('https://in-depth.vedgupta.in/api/progress', {
        method: 'POST',
        headers: {
          Cookie: sessionCookieHeader,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          mode: 'replace',
          courses: {
            sql: { completed: ['btree-pages'], xp: 50 }
          }
        })
      }),
      env
    });
    const post3Json = await post3.json();
    assert.deepEqual(post3Json.courses.sql.completed, ['btree-pages']);
    assert.equal(tursoPipelineCalls - callsBeforeReplace, 1);

    // GET returns persisted state in 1 single Turso pipeline call
    const callsBeforeGet = tursoPipelineCalls;
    const getProg = await progressGet({
      request: new Request('https://in-depth.vedgupta.in/api/progress', {
        headers: { Cookie: sessionCookieHeader }
      }),
      env
    });
    assert.equal(getProg.status, 200);
    assert.equal(tursoPipelineCalls - callsBeforeGet, 1);
    const getProgJson = await getProg.json();
    assert.deepEqual(getProgJson.courses.sql.completed, ['btree-pages']);
    assert.equal(getProgJson.lastActive.slug, 'mvcc-internals');
    assert.equal(getProgJson.extras['indepth:sql:solved-challenges'], '["ch1"]');

    // 7. Logout clears both session and hint cookies
    const logoutRes = await logoutPost({
      request: new Request('https://in-depth.vedgupta.in/api/auth/logout', {
        method: 'POST',
        headers: { Cookie: sessionCookieHeader }
      }),
      env
    });
    assert.equal(logoutRes.status, 200);
    assert.equal(extractCookieValue(logoutRes.headers.getSetCookie(), SESSION_COOKIE_NAME), '');
    assert.equal(extractCookieValue(logoutRes.headers.getSetCookie(), HINT_COOKIE_NAME), '');

    const logoutGetRes = await logoutGet({
      request: new Request('https://in-depth.vedgupta.in/api/auth/logout?returnTo=%2Fdsa%2F', {
        headers: { Cookie: sessionCookieHeader }
      }),
      env
    });
    assert.equal(logoutGetRes.status, 302);
    assert.equal(logoutGetRes.headers.get('location'), '/dsa/');
    assert.equal(extractCookieValue(logoutGetRes.headers.getSetCookie(), HINT_COOKIE_NAME), '');

    assert.ok(parseCookies(new Request('https://x.test', { headers: { Cookie: 'a=1; b=two' } })).b === 'two');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('api middleware enforces same-origin on mutations, security headers, and error boundary', async () => {
  // 1. Cross-origin mutating POST is blocked with 403
  const crossOriginRes = await middlewareOnRequest({
    request: new Request('https://in-depth.vedgupta.in/api/progress', {
      method: 'POST',
      headers: { Origin: 'https://evil.example' }
    }),
    next: async () => new Response('should-not-run')
  });
  assert.equal(crossOriginRes.status, 403);
  assert.deepEqual(await crossOriginRes.json(), { error: 'forbidden_origin' });
  assert.equal(crossOriginRes.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(crossOriginRes.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(crossOriginRes.headers.get('Cache-Control'), 'no-store, private');

  // 2. Same-origin POST succeeds and gets security headers
  const sameOriginRes = await middlewareOnRequest({
    request: new Request('https://in-depth.vedgupta.in/api/progress', {
      method: 'POST',
      headers: { Origin: 'https://in-depth.vedgupta.in' }
    }),
    next: async () => new Response(JSON.stringify({ ok: true }), { status: 200 })
  });
  assert.equal(sameOriginRes.status, 200);
  assert.equal(sameOriginRes.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(sameOriginRes.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(sameOriginRes.headers.get('Cache-Control'), 'no-store, private');

  // 3. Uncaught error in downstream handler returns 500 JSON with security headers
  const errorRes = await middlewareOnRequest({
    request: new Request('https://in-depth.vedgupta.in/api/progress'),
    next: async () => {
      throw new Error('boom');
    }
  });
  assert.equal(errorRes.status, 500);
  assert.deepEqual(await errorRes.json(), { error: 'internal_error' });
  assert.equal(errorRes.headers.get('X-Content-Type-Options'), 'nosniff');
});

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SERVICES,
  validateTargets,
  checkAuthentication
} from './checks.mjs';

const origin = 'https://staging.ystemandchess.com';

function targets() {
  return Object.fromEntries(
    SERVICES.map(service => [service, origin])
  );
}

function setup() {
  const calls = [];

  const responses = [
    new Response(null, { status: 401 }),
    Response.json({ token: 'mock-jwt' }),
    new Response(null, { status: 200 }),
    Response.json({ username: 'synthetic-student' })
  ];

  const options = {
    targets: targets(),
    username: 'synthetic-student',
    password: 'mock-password',
    fetchImpl: async (url, config) => {
      calls.push({ url, config });
      assert.ok(responses.length);
      return responses.shift();
    }
  };

  return { options, calls, responses };
}

test('accepts approved staging targets', () => {
  assert.equal(validateTargets(targets()), origin);
});

test('rejects production targets', () => {
  const invalid = targets();
  invalid.middlewareNode = 'https://ystemandchess.com';

  assert.throws(
    () => validateTargets(invalid),
    /Unapproved/
  );
});

test('rejects missing targets', () => {
  const invalid = targets();
  delete invalid.chessServer;

  assert.throws(
    () => validateTargets(invalid),
    /Invalid/
  );
});

test('rejects insecure targets', () => {
  const invalid = targets();
  invalid.middlewareNode = 'http://staging.ystemandchess.com';

  assert.throws(
    () => validateTargets(invalid),
    /Unapproved/
  );
});

test('verifies authenticated user journey', async () => {
  const f = setup();

  const result = await checkAuthentication(f.options);

  assert.deepEqual(result, {
    authentication: true,
    sessionValidation: true,
    identity: true
  });

  assert.equal(f.calls.length, 4);

  assert.equal(
    f.calls[1].url,
    `${origin}/middleware/auth/login`
  );

  assert.equal(
    f.calls[1].config.method,
    'POST'
  );

  assert.deepEqual(
    JSON.parse(f.calls[1].config.body),
    {
      username: 'synthetic-student',
      password: 'mock-password'
    }
  );

  assert.equal(
    f.calls[3].config.headers.authorization,
    'Bearer mock-jwt'
  );

  assert.ok(
    f.calls.every(call => call.config.redirect === 'error')
  );
});

test('rejects missing credentials', async () => {
  const f = setup();
  f.options.password = '';

  await assert.rejects(
    checkAuthentication(f.options),
    /credentials required/
  );

  assert.equal(f.calls.length, 0);
});

test('rejects failed login', async () => {
  const f = setup();
  f.responses[1] = new Response(null, { status: 400 });

  await assert.rejects(
    checkAuthentication(f.options),
    /Authentication check failed/
  );
});

test('rejects missing JWT', async () => {
  const f = setup();
  f.responses[1] = Response.json({});

  await assert.rejects(
    checkAuthentication(f.options),
    /token missing/
  );
});

test('rejects incorrect user identity', async () => {
  const f = setup();
  f.responses[3] = Response.json({
    username: 'wrong-user'
  });

  await assert.rejects(
    checkAuthentication(f.options),
    /identity mismatch/
  );
});

test('rejects unauthorized session', async () => {
  const f = setup();
  f.responses[2] = new Response(null, { status: 401 });

  await assert.rejects(
    checkAuthentication(f.options),
    /Authentication check failed/
  );
});

import { checkLessons } from './checks.mjs';

function setupLessons() {
  const calls = [];

  const responses = [
    Response.json(10),
    Response.json({ fen: 'mock-fen' }),
    Response.json(2)
  ];

  const options = {
    targets: targets(),
    token: 'mock-jwt',
    fetchImpl: async (url, config) => {
      calls.push({ url, config });
      assert.ok(responses.length);
      return responses.shift();
    }
  };

  return { options, calls, responses };
}

test('verifies lesson content and progress', async () => {
  const f = setupLessons();

  assert.deepEqual(
    await checkLessons(f.options),
    {
      lessonLoading: true,
      lessonProgress: false,
    lessonProgressResponse: true
    }
  );

  assert.equal(f.calls.length, 3);

  assert.ok(f.calls.every(call =>
    call.config.headers.authorization === 'Bearer mock-jwt'
  ));

  assert.ok(f.calls.every(call =>
    call.config.redirect === 'error'
  ));

  assert.deepEqual(
    f.calls.map(call => call.url),
    [
      `${origin}/middleware/lessons/getTotalPieceLesson?piece=pawn`,
      `${origin}/middleware/lessons/getLesson?piece=pawn&lessonNum=1`,
      `${origin}/middleware/lessons/getCompletedLessonCount?piece=pawn`
    ]
  );
});

test('rejects missing lesson authentication', async () => {
  const f = setupLessons();
  f.options.token = '';

  await assert.rejects(
    checkLessons(f.options),
    /authentication required/
  );

  assert.equal(f.calls.length, 0);
});

test('rejects invalid lesson count', async () => {
  const f = setupLessons();
  f.responses[0] = Response.json(0);

  await assert.rejects(
    checkLessons(f.options),
    /Invalid lesson count/
  );
});

test('rejects empty lesson content', async () => {
  const f = setupLessons();
  f.responses[1] = Response.json({});

  await assert.rejects(
    checkLessons(f.options),
    /Invalid lesson content/
  );
});

test('rejects missing lesson progress', async () => {
  const f = setupLessons();
  f.responses[2] = Response.json({});

  await assert.rejects(
    checkLessons(f.options),
    /Invalid lesson progress/
  );
});

test('rejects negative lesson progress', async () => {
  const f = setupLessons();
  f.responses[2] = Response.json(-1);

  await assert.rejects(
    checkLessons(f.options),
    /Invalid lesson progress/
  );
});

test('rejects progress exceeding lesson count', async () => {
  const f = setupLessons();
  f.responses[2] = Response.json(11);

  await assert.rejects(
    checkLessons(f.options),
    /Invalid lesson progress/
  );
});

test('rejects failed lesson requests', async () => {
  const f = setupLessons();
  f.responses[1] = new Response(null, { status: 500 });

  await assert.rejects(
    checkLessons(f.options),
    /Lesson request failed/
  );
});

test('rejects production lesson targets', async () => {
  const f = setupLessons();
  f.options.targets.middlewareNode =
    'https://ystemandchess.com';

  await assert.rejects(
    checkLessons(f.options),
    /Unapproved/
  );

  assert.equal(f.calls.length, 0);
});

test('connects authentication and lesson verification', async () => {
  const f = setup();

  f.options.includeLessons = true;

  f.responses.push(
    Response.json(10),
    Response.json({ fen: 'mock-fen' }),
    Response.json(2)
  );

  const result = await checkAuthentication(f.options);

  assert.deepEqual(result, {
    authentication: true,
    sessionValidation: true,
    identity: true,
    lessonLoading: true,
    lessonProgress: false,
    lessonProgressResponse: true
  });

  assert.equal(f.calls.length, 7);

  assert.ok(f.calls.slice(4).every(call =>
    call.config.headers.authorization === 'Bearer mock-jwt'
  ));

  assert.equal(Object.hasOwn(result, 'token'), false);
});

test('combined journey rejects failed lesson verification', async () => {
  const f = setup();

  f.options.includeLessons = true;
  f.responses.push(
    new Response(null, { status: 500 })
  );

  await assert.rejects(
    checkAuthentication(f.options),
    /Lesson request failed/
  );
});

import { readBoundedJson } from './checks.mjs';

test('accepts bounded JSON responses', async () => {
  assert.deepEqual(
    await readBoundedJson(Response.json({ ok: true })),
    { ok: true }
  );
});

test('rejects oversized API responses', async () => {
  const response = Response.json({
    data: 'x'.repeat(1024 * 1024)
  });

  await assert.rejects(
    readBoundedJson(response),
    /API response too large/
  );
});

test('rejects malformed API JSON', async () => {
  await assert.rejects(
    readBoundedJson(new Response('{invalid')),
    SyntaxError
  );
});

test('rejects missing API response body', async () => {
  await assert.rejects(
    readBoundedJson(new Response(null)),
    /Missing API response body/
  );
});


test('rejects zero progress and possible guest fallback', async () => {
  const f = setupLessons();
  f.responses[2] = Response.json(0);

  await assert.rejects(
    checkLessons(f.options),
    /Invalid lesson progress/
  );
});

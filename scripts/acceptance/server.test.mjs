import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

import { createAcceptanceServer } from './server.mjs';
import { SERVICES } from './checks.mjs';

const token = 'mock-acceptance-token-for-local-testing';
const origin = 'https://staging.ystemandchess.com';

function payload() {
  return {
    environment: 'staging',
    releaseId: 'raaaaaaaaaaaa-123-1',
    phase: 'candidate',
    targets: Object.fromEntries(
      SERVICES.map(service => [service, origin])
    )
  };
}

async function setup(t) {
  const server = createAcceptanceServer({ token });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  t.after(async () => {
    await new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    });
  });

  const base = `http://127.0.0.1:${server.address().port}`;

  return async ({
    path = '/acceptance',
    method = 'POST',
    authorization = `Bearer ${token}`,
    contentType = 'application/json',
    body = JSON.stringify(payload())
  } = {}) => {
    return fetch(`${base}${path}`, {
      method,
      headers: {
        authorization,
        'content-type': contentType
      },
      ...(method === 'GET' ? {} : { body })
    });
  };
}

test('rejects missing server token', () => {
  assert.throws(
    () => createAcceptanceServer(),
    /Secure acceptance token required/
  );
});

test('rejects weak server token', () => {
  assert.throws(
    () => createAcceptanceServer({ token: 'weak' }),
    /Secure acceptance token required/
  );
});

test('rejects incorrect bearer token', async t => {
  const request = await setup(t);
  const response = await request({
    authorization: 'Bearer wrong-token'
  });

  assert.equal(response.status, 401);
  assert.equal((await response.json()).healthy, false);
});

test('rejects missing bearer token', async t => {
  const request = await setup(t);
  const response = await request({
    authorization: ''
  });

  assert.equal(response.status, 401);
});

test('rejects unsupported HTTP methods', async t => {
  const request = await setup(t);
  const response = await request({ method: 'GET' });

  assert.equal(response.status, 405);
});

test('rejects unknown endpoint', async t => {
  const request = await setup(t);
  const response = await request({ path: '/unknown' });

  assert.equal(response.status, 404);
});

test('rejects unsupported content type', async t => {
  const request = await setup(t);
  const response = await request({
    contentType: 'text/plain'
  });

  assert.equal(response.status, 415);
});

test('rejects malformed JSON', async t => {
  const request = await setup(t);
  const response = await request({ body: '{invalid' });

  assert.equal(response.status, 400);
});

test('rejects production environment', async t => {
  const request = await setup(t);
  const data = payload();
  data.environment = 'production';

  const response = await request({
    body: JSON.stringify(data)
  });

  assert.equal(response.status, 400);
});

test('rejects production target', async t => {
  const request = await setup(t);
  const data = payload();
  data.targets.middlewareNode = 'https://ystemandchess.com';

  const response = await request({
    body: JSON.stringify(data)
  });

  assert.equal(response.status, 400);
});

test('rejects unsupported deployment phase', async t => {
  const request = await setup(t);
  const data = payload();
  data.phase = 'unknown';

  const response = await request({
    body: JSON.stringify(data)
  });

  assert.equal(response.status, 400);
});

test('rejects invalid release identifier', async t => {
  const request = await setup(t);
  const data = payload();
  data.releaseId = '../invalid';

  const response = await request({
    body: JSON.stringify(data)
  });

  assert.equal(response.status, 400);
});

test('valid requests fail closed until checks are complete', async t => {
  const request = await setup(t);
  const response = await request();

  assert.equal(response.status, 503);

  assert.deepEqual(await response.json(), {
    healthy: false,
    environment: 'staging',
    releaseId: 'raaaaaaaaaaaa-123-1',
    phase: 'candidate',
    error: 'Acceptance verification incomplete'
  });
});

test('rejects oversized request bodies', async t => {
  const request = await setup(t);

  const response = await request({
    body: JSON.stringify({
      ...payload(),
      padding: 'x'.repeat(20000)
    })
  });

  assert.equal(response.status, 400);
  assert.equal((await response.json()).healthy, false);
});

test('rejects missing service targets', async t => {
  const request = await setup(t);
  const data = payload();

  delete data.targets.chessServer;

  const response = await request({
    body: JSON.stringify(data)
  });

  assert.equal(response.status, 400);
});

test('rejects unexpected service targets', async t => {
  const request = await setup(t);
  const data = payload();

  data.targets.unapprovedService = origin;

  const response = await request({
    body: JSON.stringify(data)
  });

  assert.equal(response.status, 400);
});

test('rejects deceptive staging URLs', async t => {
  const request = await setup(t);
  const data = payload();

  data.targets.middlewareNode =
    'https://staging.ystemandchess.com.example.com';

  const response = await request({
    body: JSON.stringify(data)
  });

  assert.equal(response.status, 400);
});

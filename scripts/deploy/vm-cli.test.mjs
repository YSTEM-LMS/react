import test from 'node:test';
import assert from 'node:assert/strict';
import { runVmRequest } from './vm-cli.mjs';

const names = {
  middlewareNode: 'middlewarenode',
  chessServer: 'chessserver',
  stockfishServer: 'stockfishserver',
  chessclient: 'chessclient',
  'react-ystemandchess': 'ystemandchess'
};

function images(digit) {
  return Object.fromEntries(
    Object.entries(names).map(([service, image]) => [
      service,
      `ghcr.io/ystem-lms/${image}@sha256:${digit.repeat(64)}`
    ])
  );
}

function setup() {
  const request = {
    environment: 'staging',
    manifest: {
      version: 1,
      commit: 'a'.repeat(40),
      releaseId: 'raaaaaaaaaaaa-123-1',
      images: {
        staging: images('b'),
        production: images('c')
      }
    }
  };

  const probe = (path, contains = 'ok') => ({
    path, status: 200, contains
  });

  const config = {
    environment: 'staging',
    enabled: true,
    ownerConfirmed: true,
    publicOrigin: 'https://staging.example.com',
    acceptanceUrl: 'https://acceptance.example.com',
    stockfishSocketPath: '/stockfishserver/socket.io',
    probes: {
      middlewareNode: probe('/middleware/health'),
      middlewareReadiness: probe('/middleware/ready'),
      chessServer: probe('/api/health'),
      stockfishServer: probe('/stockfishserver/health'),
      chessclient: probe('/chessclient/', '<html'),
      'react-ystemandchess': probe('/', '<html')
    }
  };

  const calls = [];

  const dependencies = {
    deploy: async options => {
      calls.push('deploy');

      await options.smoke({
        releaseId: request.manifest.releaseId,
        phase: 'observation'
      });

      return { status: 'deployed' };
    },

    http: async (origin, probe) => {
      calls.push(probe.path);
      assert.equal(origin, config.publicOrigin);
    },

    smoke: async (data, options) => {
      calls.push('acceptance');
      assert.equal(options.token, 'test-token');
      assert.equal(Object.keys(data.targets).length, 5);
    }
  };

  return {
    request, config, calls, dependencies
  };
}

test('VM command integrates readiness and acceptance verification', async () => {
  const f = setup();

  const result = await runVmRequest(
    f.request, f.config, 'test-token', f.dependencies
  );

  assert.equal(result.status, 'deployed');

  assert.deepEqual(f.calls, [
    'deploy', '/middleware/ready', 'acceptance'
  ]);
});

test('VM command rejects environment mismatch', async () => {
  const f = setup();
  f.config.environment = 'production';

  await assert.rejects(
    runVmRequest(
      f.request, f.config, 'test-token', f.dependencies
    ),
    /environment mismatch/
  );

  assert.deepEqual(f.calls, []);
});

test('VM command requires owner authorization', async () => {
  const f = setup();
  f.config.ownerConfirmed = false;

  await assert.rejects(
    runVmRequest(
      f.request, f.config, 'test-token', f.dependencies
    ),
    /not authorized/
  );
});

test('VM command requires an acceptance token', async () => {
  const f = setup();

  await assert.rejects(
    runVmRequest(
      f.request, f.config, '', f.dependencies
    ),
    /Acceptance token is required/
  );
});

test('VM command rejects incorrect readiness routes', async () => {
  const f = setup();
  f.config.probes.middlewareReadiness.path = '/';

  await assert.rejects(
    runVmRequest(
      f.request, f.config, 'test-token', f.dependencies
    ),
    /health and readiness routes required/
  );
});

test('VM command rejects insecure public origins', async () => {
  const f = setup();
  f.config.publicOrigin = 'http://staging.example.com';

  await assert.rejects(
    runVmRequest(
      f.request, f.config, 'test-token', f.dependencies
    ),
    /HTTPS/
  );
});

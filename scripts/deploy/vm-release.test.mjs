import test from 'node:test';
import assert from 'node:assert/strict';
import { createComposeOverride } from './vm-release.mjs';

const commit = 'a'.repeat(40);

const names = {
  middlewareNode: 'middlewarenode',
  chessServer: 'chessserver',
  stockfishServer: 'stockfishserver',
  chessclient: 'chessclient',
  'react-ystemandchess': 'ystemandchess'
};

function makeImages(digit) {
  return Object.fromEntries(
    Object.entries(names).map(([service, image]) => [
      service,
      `ghcr.io/ystem-lms/${image}@sha256:${digit.repeat(64)}`
    ])
  );
}

function makeManifest() {
  return {
    version: 1,
    commit,
    releaseId: `r${commit.slice(0, 12)}-123-1`,
    images: {
      staging: makeImages('b'),
      production: makeImages('c')
    }
  };
}

const serviceMap = {
  middleware: 'middlewareNode',
  'chess-server': 'chessServer',
  'stockfish-server': 'stockfishServer',
  'chess-client': 'chessclient',
  frontend: 'react-ystemandchess'
};

test('generates immutable Compose image overrides', () => {
  const manifest = makeManifest();
  const result = createComposeOverride(
    manifest, 'staging', serviceMap
  );

  assert.equal(Object.keys(result.services).length, 5);

  for (const [service, source] of Object.entries(serviceMap)) {
    assert.equal(
      result.services[service].image,
      manifest.images.staging[source]
    );
  }
});

test('keeps staging and production images separate', () => {
  const manifest = makeManifest();

  const staging = createComposeOverride(
    manifest, 'staging', serviceMap
  );

  const production = createComposeOverride(
    manifest, 'production', serviceMap
  );

  assert.notEqual(
    staging.services.frontend.image,
    production.services.frontend.image
  );
});

test('rejects invalid environments', () => {
  assert.throws(() => createComposeOverride(
    makeManifest(), 'development', serviceMap
  ), /Invalid deployment environment/);
});

test('rejects unknown release services', () => {
  assert.throws(() => createComposeOverride(
    makeManifest(), 'staging', { frontend: 'unknown' }
  ), /Unknown release service/);
});

test('rejects empty service mappings', () => {
  assert.throws(() => createComposeOverride(
    makeManifest(), 'staging', {}
  ), /cannot be empty/);
});

test('rejects invalid Compose service names', () => {
  assert.throws(() => createComposeOverride(
    makeManifest(), 'staging', { '../invalid': 'chessServer' }
  ), /Invalid Compose service name/);
});

test('rejects mutable image tags', () => {
  const manifest = makeManifest();

  manifest.images.staging.middlewareNode =
    'ghcr.io/ystem-lms/middlewarenode:latest';

  assert.throws(() => createComposeOverride(
    manifest, 'staging', serviceMap
  ), /Invalid image digest/);
});

test('rejects missing service mappings', () => {
  assert.throws(() => createComposeOverride(
    makeManifest(), 'staging', null
  ), /Service mapping is required/);
});

import { validateServiceMapping } from './vm-release.mjs';

test('accepts mappings for existing Compose services', () => {
  assert.equal(
    validateServiceMapping(serviceMap, [
      ...Object.keys(serviceMap), 'mongo'
    ]),
    true
  );
});

test('rejects nonexistent Compose services', () => {
  assert.throws(() => validateServiceMapping(
    { unknown: 'middlewareNode' },
    Object.keys(serviceMap)
  ), /Unknown Compose service/);
});

test('rejects duplicate release service mappings', () => {
  assert.throws(() => validateServiceMapping(
    {
      frontend: 'middlewareNode',
      middleware: 'middlewareNode'
    },
    Object.keys(serviceMap)
  ), /Duplicate release service/);
});

test('rejects missing Compose service inventory', () => {
  assert.throws(() => validateServiceMapping(
    serviceMap, []
  ), /Available Compose services are required/);
});

test('rejects empty deployment mappings', () => {
  assert.throws(() => validateServiceMapping(
    {}, Object.keys(serviceMap)
  ), /cannot be empty/);
});

import { deployVmRelease } from './vm-release.mjs';

function deploymentConfig(overrides = {}) {
  return {
    manifest: makeManifest(),
    environment: 'staging',
    serviceMap,
    availableServices: Object.keys(serviceMap),
    enabled: true,
    ...overrides
  };
}

function mockDeployment(failures = []) {
  const calls = [];
  const snapshot = { releaseId: 'previous-release' };

  const names = [
    'checkBaseline',
    'captureBaseline',
    'persistSnapshot',
    'pullImages',
    'prepareReplacement',
    'applyRelease',
    'verifyRelease',
    'restoreBaseline',
    'verifyBaseline'
  ];

  const operations = Object.fromEntries(
    names.map(name => [
      name,
      async (...args) => {
        calls.push(name);

        if (failures.includes(name)) {
          throw new Error(`${name} failed`);
        }

        if (name === 'captureBaseline') {
          return snapshot;
        }

        if ([
          'persistSnapshot',
          'restoreBaseline',
          'verifyBaseline'
        ].includes(name)) {
          assert.equal(args[0], snapshot);
        }
      }
    ])
  );

  return { calls, operations };
}

test('successful VM deployment follows the correct order', async () => {
  const { calls, operations } = mockDeployment();

  const result = await deployVmRelease(
    deploymentConfig(), operations
  );

  assert.equal(result.status, 'deployed');
  assert.equal(result.environment, 'staging');

  assert.deepEqual(calls, [
    'checkBaseline',
    'captureBaseline',
    'persistSnapshot',
    'pullImages',
    'prepareReplacement',
    'applyRelease',
    'verifyRelease'
  ]);
});

test('disabled deployment performs no operations', async () => {
  const { calls, operations } = mockDeployment();

  await assert.rejects(
    deployVmRelease(
      deploymentConfig({ enabled: false }), operations
    ),
    /VM deployment is disabled/
  );

  assert.deepEqual(calls, []);
});

test('unhealthy baseline prevents deployment', async () => {
  const { calls, operations } =
    mockDeployment(['checkBaseline']);

  await assert.rejects(
    deployVmRelease(deploymentConfig(), operations),
    /checkBaseline failed/
  );

  assert.deepEqual(calls, ['checkBaseline']);
});

test('snapshot persistence failure prevents deployment', async () => {
  const { calls, operations } =
    mockDeployment(['persistSnapshot']);

  await assert.rejects(
    deployVmRelease(deploymentConfig(), operations),
    /persistSnapshot failed/
  );

  assert.deepEqual(calls, [
    'checkBaseline',
    'captureBaseline',
    'persistSnapshot'
  ]);
});

test('image pull failure prevents container replacement', async () => {
  const { calls, operations } =
    mockDeployment(['pullImages']);

  await assert.rejects(
    deployVmRelease(deploymentConfig(), operations),
    /pullImages failed/
  );

  assert.equal(calls.includes('applyRelease'), false);
});

test('failed deployment restores and verifies baseline', async () => {
  const { calls, operations } =
    mockDeployment(['applyRelease']);

  await assert.rejects(
    deployVmRelease(deploymentConfig(), operations),
    /previous release restored/
  );

  assert.deepEqual(calls.slice(-2), [
    'restoreBaseline',
    'verifyBaseline'
  ]);
});

test('failed health checks trigger automatic rollback', async () => {
  const { calls, operations } =
    mockDeployment(['verifyRelease']);

  await assert.rejects(
    deployVmRelease(deploymentConfig(), operations),
    /previous release restored/
  );

  assert.deepEqual(calls.slice(-2), [
    'restoreBaseline',
    'verifyBaseline'
  ]);
});

test('rollback failure remains an explicit failure', async () => {
  const { operations } =
    mockDeployment(['verifyRelease', 'restoreBaseline']);

  await assert.rejects(
    deployVmRelease(deploymentConfig(), operations),
    {
      name: 'AggregateError',
      message: 'VM deployment and rollback failed'
    }
  );
});

test('failed rollback verification never claims recovery', async () => {
  const { operations } =
    mockDeployment(['verifyRelease', 'verifyBaseline']);

  await assert.rejects(
    deployVmRelease(deploymentConfig(), operations),
    {
      name: 'AggregateError',
      message: 'VM deployment and rollback failed'
    }
  );
});

test('missing deployment operations prevent execution', async () => {
  const { calls, operations } = mockDeployment();

  delete operations.restoreBaseline;

  await assert.rejects(
    deployVmRelease(deploymentConfig(), operations),
    /Missing deployment operation/
  );

  assert.deepEqual(calls, []);
});

test('pre-replacement validation failure does not attempt rollback', async () => {
  const { calls, operations } =
    mockDeployment(['prepareReplacement']);

  await assert.rejects(
    deployVmRelease(deploymentConfig(), operations),
    /prepareReplacement failed/
  );

  assert.equal(calls.at(-1), 'prepareReplacement');
  assert.equal(calls.includes('applyRelease'), false);
  assert.equal(calls.includes('restoreBaseline'), false);
});

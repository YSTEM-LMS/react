import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import {
  SERVICES, deployRelease, restoreRelease, validateConfig, validateManifest, validateFrontend, assertCurrentMain,
} from './release.mjs';
import { checkEngine, checkHttp, smokeRelease } from './smoke.mjs';

const commit = 'a'.repeat(40);
const releaseId = `r${commit.slice(0, 12)}-123-1`;
const digest = `sha256:${'b'.repeat(64)}`;
const names = ['middlewarenode', 'chessserver', 'stockfishserver', 'chessclient', 'ystemandchess'];

function fixture() {
  const config = {
    environment: 'staging',
    subscriptionId: '11111111-2222-3333-4444-555555555555',
    resourceGroup: 'test-rg',
    storageAccount: 'releasestorage',
    storageContainer: 'releases',
    acceptanceUrl: 'https://acceptance.example.com',
    apps: Object.fromEntries(SERVICES.map((service, index) => [service, {
      name: `app-${names[index]}`,
      probe: { path: '/health', status: 200, contains: 'ok' },
      ...(service === 'stockfishServer' ? { socketPath: '/socket.io' } : {}),
    }])),
  };
  const images = Object.fromEntries(SERVICES.map((service, index) =>
    [service, `ghcr.io/ystem-lms/${names[index]}@${digest}`]));
  const manifest = { version: 1, releaseId, commit, images: { staging: images, production: images } };
  const apps = new Map();
  const revisions = new Map();
  for (const app of Object.values(config.apps)) {
    const old = `${app.name}--old`;
    apps.set(app.name, { properties: {
      latestRevisionName: old,
      configuration: { activeRevisionsMode: 'Multiple', ingress: {
        fqdn: `${app.name}.example.com`, traffic: [{ revisionName: old, weight: 100 }],
      } },
    } });
    revisions.set(old, { properties: {
      active: true, provisioningState: 'Provisioned', healthState: 'Healthy', runningState: 'Running', replicas: 1,
      fqdn: `${old}.example.com`,
      template: { containers: [{ image: `ghcr.io/ystem-lms/old@${digest}` }], scale: { minReplicas: 1 } },
    } });
  }
  const mutations = [];
  const phases = [];
  let snapshot;
  const azure = async (args) => {
    const name = args[args.indexOf('--name') + 1];
    if (args[1] === 'show') return structuredClone(apps.get(name));
    if (args[1] === 'revision' && args[2] === 'show') {
      return structuredClone(revisions.get(args[args.indexOf('--revision') + 1]));
    }
    if (args[1] === 'revision' && args[2] === 'copy') {
      mutations.push({ operation: 'copy', name });
      const candidate = `${name}--${args[args.indexOf('--revision-suffix') + 1]}`;
      revisions.set(candidate, { properties: {
        active: true, provisioningState: 'Provisioned', healthState: 'Healthy', runningState: 'Running', replicas: 1,
        fqdn: `${candidate}.example.com`,
        template: { containers: [{ image: args[args.indexOf('--image') + 1] }], scale: { minReplicas: 1 } },
      } });
      apps.get(name).properties.latestRevisionName = candidate;
      return null;
    }
    if (args[1] === 'ingress' && args[3] === 'set') {
      mutations.push({ operation: 'traffic', name });
      apps.get(name).properties.configuration.ingress.traffic = args.slice(args.indexOf('--revision-weight') + 1)
        .map((entry) => {
          const [revisionName, weight] = entry.split('=');
          return { revisionName, weight: Number(weight) };
        });
      return null;
    }
    throw new Error(`Unexpected mocked Azure operation: ${args.slice(0, 4).join(' ')}`);
  };
  const deps = {
    azure,
    smoke: async ({ phase }) => phases.push(phase),
    persist: async (value) => {
      assert.equal(mutations.length, 0, 'snapshot must precede mutations');
      snapshot = structuredClone(value);
    },
    wait: async () => {},
  };
  return { config, manifest, apps, revisions, mutations, phases, deps, get snapshot() { return snapshot; } };
}

function assertRestored(f) {
  for (const [name, state] of f.apps) {
    assert.deepEqual(state.properties.configuration.ingress.traffic, [{ revisionName: `${name}--old`, weight: 100 }]);
  }
}

test('successful release saves the baseline, checks candidates, and promotes all five immutable images', async () => {
  const f = fixture();
  const snapshot = await deployRelease(f.config, f.manifest, f.deps);
  assert.equal(snapshot.releaseId, releaseId);
  assert.deepEqual(f.phases.slice(0, 2), ['baseline', 'candidate']);
  assert.equal(f.mutations.filter((entry) => entry.operation === 'copy').length, 5);
  assert.equal(f.mutations.filter((entry) => entry.operation === 'traffic').length, 5);
  assert.equal(f.phases.filter((phase) => phase === 'observation').length, 8);
  for (const [name, state] of f.apps) {
    assert.deepEqual(state.properties.configuration.ingress.traffic,
      [{ revisionName: `${name}--${releaseId}`, weight: 100 }]);
  }
});

test('baseline or durable snapshot failure prevents all app mutations', async () => {
  for (const failure of ['smoke', 'persist']) {
    const f = fixture();
    f.deps[failure] = async () => { throw new Error('unavailable'); };
    await assert.rejects(deployRelease(f.config, f.manifest, f.deps), /unavailable/);
    assert.equal(f.mutations.length, 0);
  }
});

test('single-revision mode, latest traffic, and tag-only baselines are rejected before mutation', async () => {
  for (const invalid of ['mode', 'traffic', 'image']) {
    const f = fixture();
    const name = f.config.apps.middlewareNode.name;
    if (invalid === 'mode') f.apps.get(name).properties.configuration.activeRevisionsMode = 'Single';
    if (invalid === 'traffic') f.apps.get(name).properties.configuration.ingress.traffic[0].latestRevision = true;
    if (invalid === 'image') f.revisions.get(`${name}--old`).properties.template.containers[0].image = 'image:latest';
    await assert.rejects(deployRelease(f.config, f.manifest, f.deps));
    assert.equal(f.mutations.length, 0);
  }
});

test('a degraded or scaled-to-zero baseline is not treated as a healthy rollback target', async () => {
  for (const invalid of ['degraded', 'no-replicas']) {
    const f = fixture();
    const name = f.config.apps.middlewareNode.name;
    const existing = f.revisions.get(`${name}--old`).properties;
    if (invalid === 'degraded') existing.runningState = 'Degraded';
    else existing.replicas = 0;
    await assert.rejects(deployRelease(f.config, f.manifest, f.deps), /not healthy/);
    assert.equal(f.mutations.length, 0);
  }
});
test('candidate failure restores baseline without ever promoting the candidate', async () => {
  const f = fixture();
  const azure = f.deps.azure;
  f.deps.azure = async (args) => {
    const result = await azure(args);
    if (args[2] === 'show' && args.includes('--revision') &&
        args[args.indexOf('--revision') + 1].endsWith(releaseId)) {
      result.properties.healthState = 'Unhealthy';
    }
    return result;
  };
  await assert.rejects(deployRelease(f.config, f.manifest, f.deps), /previous traffic restored/);
  assertRestored(f);
  assert.ok(!f.phases.includes('candidate'));
  assert.equal(f.phases.at(-1), 'recovery');
});

test('failed candidate acceptance and partial promotion both trigger verified restoration', async () => {
  for (const failedPhase of ['candidate', 'promoted-stockfishServer', 'observation']) {
    const f = fixture();
    f.deps.smoke = async ({ phase }) => {
      f.phases.push(phase);
      if (phase === failedPhase) throw new Error('acceptance failed');
    };
    await assert.rejects(deployRelease(f.config, f.manifest, f.deps), /previous traffic restored/);
    assertRestored(f);
    assert.equal(f.phases.at(-1), 'recovery');
  }
});

test('recovery restores an existing split exactly rather than guessing one previous revision', async () => {
  const f = fixture();
  const name = f.config.apps.middlewareNode.name;
  f.revisions.set(`${name}--older`, structuredClone(f.revisions.get(`${name}--old`)));
  f.apps.get(name).properties.configuration.ingress.traffic = [
    { revisionName: `${name}--old`, weight: 70 },
    { revisionName: `${name}--older`, weight: 30 },
  ];
  f.deps.smoke = async ({ phase }) => {
    if (phase === 'promoted-stockfishServer') throw new Error('partial release failed');
  };
  await assert.rejects(deployRelease(f.config, f.manifest, f.deps), /previous traffic restored/);
  assert.deepEqual(f.apps.get(name).properties.configuration.ingress.traffic, [
    { revisionName: `${name}--old`, weight: 70 },
    { revisionName: `${name}--older`, weight: 30 },
  ]);
});

test('candidate readiness has a deadline and does not promote an unready revision', async () => {
  const f = fixture();
  const azure = f.deps.azure;
  f.deps.azure = async (args) => {
    const result = await azure(args);
    if (args[2] === 'show' && args.includes('--revision') &&
        args[args.indexOf('--revision') + 1].endsWith(releaseId)) {
      result.properties.provisioningState = 'Provisioning';
    }
    return result;
  };
  await assert.rejects(deployRelease(f.config, f.manifest, f.deps), /readiness deadline/);
  assertRestored(f);
  assert.ok(!f.phases.includes('candidate'));
});

test('copy command failure after a partial deployment restores all prior traffic', async () => {
  const f = fixture();
  const azure = f.deps.azure;
  f.deps.azure = async (args) => {
    if (args[2] === 'copy' && args.includes(f.config.apps.stockfishServer.name)) {
      throw new Error('Azure copy failed');
    }
    return azure(args);
  };
  await assert.rejects(deployRelease(f.config, f.manifest, f.deps), /previous traffic restored/);
  assertRestored(f);
});

test('independent recovery rejects newer revisions and foreign snapshots before changing traffic', async () => {
  const f = fixture();
  await deployRelease(f.config, f.manifest, f.deps);
  const count = f.mutations.length;
  const last = f.config.apps['react-ystemandchess'].name;
  f.apps.get(last).properties.latestRevisionName = `${last}--newer`;
  await assert.rejects(restoreRelease(f.config, f.snapshot, f.deps), /Newer revision/);
  assert.equal(f.mutations.length, count);
  const altered = { ...f.snapshot, environment: 'production' };
  await assert.rejects(restoreRelease(f.config, altered, f.deps), /identity/);
  assert.equal(f.mutations.length, count);
});

test('recovery attempts the remaining apps after an Azure traffic failure and never claims success', async () => {
  const f = fixture();
  await deployRelease(f.config, f.manifest, f.deps);
  const azure = f.deps.azure;
  const attempted = [];
  f.deps.azure = async (args) => {
    if (args[1] === 'ingress') {
      const name = args[args.indexOf('--name') + 1];
      attempted.push(name);
      if (name === f.config.apps.stockfishServer.name) throw new Error('restore failed');
    }
    return azure(args);
  };
  await assert.rejects(restoreRelease(f.config, f.snapshot, f.deps), AggregateError);
  assert.equal(attempted.length, 5);
});

test('failed recovery remains an explicit deployment failure', async () => {
  const f = fixture();
  f.deps.smoke = async ({ phase }) => {
    if (phase === 'candidate' || phase === 'recovery') throw new Error('monitor failed');
  };
  await assert.rejects(deployRelease(f.config, f.manifest, f.deps),
    /recovery could not be verified/);
});

test('invalid configuration and missing immutable release images fail closed', () => {
  const f = fixture();
  assert.throws(() => validateConfig(f.config, 'production'), /environment/);
  assert.throws(() => validateConfig({ ...f.config, apps: {} }, 'staging'), /five/);
  const manifest = structuredClone(f.manifest);
  manifest.images.production.stockfishServer = 'ghcr.io/ystem-lms/stockfishserver:latest';
  assert.throws(() => validateManifest(manifest), /digest/);
  manifest.images.production.stockfishServer = `ghcr.io/ystem-lms/stockfishserver@${digest}@unexpected`;
  assert.throws(() => validateManifest(manifest), /digest/);
  assert.throws(() => validateFrontend({}), /HTTPS/);
});

test('CLI deployment and recovery stay disabled without explicit activation/authorization', () => {
  const f = fixture();
  const env = {
    ...process.env,
    DEPLOYMENT_CONFIG: JSON.stringify(f.config),
    DEPLOY_ENV: 'staging',
    DEPLOY_OWNER_SETUP_CONFIRMED: 'true',
    ACCEPTANCE_TOKEN: 'test-token',
    DEPLOY_ENABLED: 'false',
    RECOVERY_CONFIRMED: 'false',
  };
  for (const command of ['deploy', 'recover']) {
    const result = spawnSync(process.execPath, ['scripts/deploy/release.mjs', command], {
      env, encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, command === 'deploy' ? /Deployment is disabled/ : /recovery confirmation/);
    assert.equal(result.stdout, '');
  }
});

test('stale or unverifiable main never passes the source gate', async () => {
  const env = { GITHUB_REPOSITORY: 'YSTEM-LMS/react', GITHUB_TOKEN: 'test-token' };
  await assertCurrentMain(commit, env, async () => ({ status: 200, json: async () => ({ object: { sha: commit } }) }));
  await assert.rejects(assertCurrentMain(commit, env,
    async () => ({ status: 200, json: async () => ({ object: { sha: 'c'.repeat(40) } }) })), /no longer/);
  await assert.rejects(assertCurrentMain(commit, env, async () => ({ status: 403 })), /Unable/);
});

test('HTTP checks reject a wrong response or SPA fallback marker', async () => {
  const probe = { path: '/health', status: 200, contains: '"status":"ok"' };
  await assert.rejects(checkHttp('https://app.example.com', probe,
    async () => ({ status: 503 })), /503/);
  await assert.rejects(checkHttp('https://app.example.com', probe,
    async () => ({ status: 200, text: async () => '<html>homepage</html>' })), /marker/);
});

test('acceptance must confirm release identity and monitor health, without leaking its token in the body', async () => {
  const f = fixture();
  const targets = Object.fromEntries(SERVICES.map((service) => [service, 'https://app.example.com']));
  const request = { config: f.config, releaseId, phase: 'candidate', targets };
  for (const bad of [false, true]) {
    await assert.rejects(smokeRelease(request, {
      token: 'private-test-token',
      engine: async () => {},
      fetchImpl: async (url, options) => {
        if (options.method === 'POST') {
          assert.ok(!options.body.includes('private-test-token'));
          return { status: 200, json: async () => ({
            healthy: bad, releaseId: 'wrong-id', environment: 'staging', phase: 'candidate',
          }) };
        }
        return { status: 200, text: async () => 'ok' };
      },
    }), /did not confirm/);
  }
  await assert.rejects(smokeRelease(request, { token: '', engine: async () => {} }), /TOKEN/);
});

test('engine smoke validates a legal move/FEN and acknowledges session cleanup', async () => {
  const require = createRequire(new URL('../../stockfishServer/package.json', import.meta.url));
  const { Chess } = require('chess.js');
  const socket = new EventEmitter();
  let cleaned = false;
  let disconnected = false;
  socket.connect = () => queueMicrotask(() => socket.emit('connect'));
  socket.disconnect = () => { disconnected = true; };
  socket.on('start-session', ({ fen }) => {
    assert.equal(fen, new Chess().fen());
    queueMicrotask(() => socket.emit('session-started', { success: true }));
  });
  socket.on('evaluate-fen', ({ fen, level }) => {
    assert.equal(level, 1);
    const game = new Chess(fen);
    game.move({ from: 'e2', to: 'e4' });
    queueMicrotask(() => socket.emit('evaluation-complete', {
      mode: 'move', move: 'e2e4', newFEN: game.fen(),
    }));
  });
  socket.on('end-session', () => {
    cleaned = true;
    queueMicrotask(() => socket.emit('session-ended', { success: true }));
  });
  await checkEngine('https://stockfish.example.com', '/socket.io', { io: () => socket });
  assert.equal(cleaned, true);
  assert.equal(disconnected, true);
  assert.equal(socket.listenerCount('session-error'), 0);
});

test('engine startup errors reject the smoke check and disconnect instead of hanging', async () => {
  const socket = new EventEmitter();
  let disconnected = false;
  socket.connect = () => queueMicrotask(() => socket.emit('connect'));
  socket.disconnect = () => { disconnected = true; };
  socket.on('start-session', () => queueMicrotask(() => socket.emit('session-error', { error: 'startup failed' })));
  await assert.rejects(checkEngine('https://stockfish.example.com', '/socket.io', { io: () => socket }),
    /failed while awaiting session-started/);
  assert.equal(disconnected, true);
  assert.equal(socket.listenerCount('session-started'), 0);
});

test('engine smoke rejects a mismatched resulting FEN and still disconnects', async () => {
  const socket = new EventEmitter();
  let disconnected = false;
  socket.connect = () => queueMicrotask(() => socket.emit('connect'));
  socket.disconnect = () => { disconnected = true; };
  socket.on('start-session', () => queueMicrotask(() => socket.emit('session-started', { success: true })));
  socket.on('evaluate-fen', () => queueMicrotask(() => socket.emit('evaluation-complete', {
    mode: 'move', move: 'e2e4', newFEN: 'incorrect',
  })));
  await assert.rejects(checkEngine('https://stockfish.example.com', '/socket.io', { io: () => socket }),
    /FEN was invalid/);
  assert.equal(disconnected, true);
});

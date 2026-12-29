import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp, rm, readFile, access, writeFile, mkdir, readdir, stat
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runVmDeployment } from './vm-runtime.mjs';

const oldImage = `sha256:${'a'.repeat(64)}`;
const newImage = `sha256:${'b'.repeat(64)}`;

const serviceMap = {
  middleware: 'middlewareNode',
  'chess-server': 'chessServer',
  'stockfish-server': 'stockfishServer',
  frontend: 'react-ystemandchess'
};

const names = {
  middlewareNode: 'middlewarenode',
  chessServer: 'chessserver',
  stockfishServer: 'stockfishserver',
  chessclient: 'chessclient',
  'react-ystemandchess': 'ystemandchess'
};

function images(digit) {
  return Object.fromEntries(
    Object.entries(names).map(([service, name]) => [
      service,
      `ghcr.io/ystem-lms/${name}@sha256:${digit.repeat(64)}`
    ])
  );
}

async function setup(t, {
  failSmoke = false,
  failRollback = false,
  failPullOnce = false,
  failPrepareOnce = false,
  timeoutReplacement = false
} = {}) {
  const stateDir = await mkdtemp(
    join(tmpdir(), 'ystem-runtime-')
  );

  t.after(() =>
    rm(stateDir, { recursive: true, force: true })
  );

  const services = Object.keys(serviceMap);
  const calls = [];
  const phases = [];

  const running = Object.fromEntries(
    services.map(s => [s, oldImage])
  );

  const ids = Object.fromEntries(
    services.map((s, i) => [
      s, String(i + 1).repeat(64)
    ])
  );

  const tags = new Map();

  const config = {
    enabled: true,
    ownerConfirmed: true,
    expectedHostname: 'test-vm',
    stateDir,
    projectName: 'ystem-staging',
    environment: 'staging',
    chessclientMode: 'static',
    serviceMap,
    cwd: stateDir,
    composeFiles: [join(stateDir, 'compose.yml')],
    manifest: {
      version: 1,
      commit: 'a'.repeat(40),
      releaseId: 'raaaaaaaaaaaa-123-1',
      images: {
        staging: images('b'),
        production: images('c')
      }
    },
    smoke: async ({ phase }) => {
      phases.push(phase);

      if (failSmoke && phase === 'observation') {
        throw new Error('Unhealthy candidate');
      }
    }
  };

  async function runner(command, rawArgs) {
    calls.push(rawArgs);

    const args = rawArgs.slice(2);

    if (args[0] === 'compose') {
      if (args.includes('config')) {
        return {
          stdout: args.includes('--services')
            ? [...services, 'mongo'].join('\n')
            : JSON.stringify({ services })
        };
      }

      if (args.includes('ps')) {
        return { stdout: ids[args.at(-1)] };
      }

      if (args.includes('pull')) {
        if (failPullOnce) {
          failPullOnce = false;
          throw new Error('Registry temporarily unavailable');
        }
        return { stdout: '' };
      }

      if (args.includes('up')) {
        if (timeoutReplacement) {
          throw Object.assign(new Error('Compose timeout'), { killed: true });
        }
        const lastFile = args.lastIndexOf('-f');

        const override = JSON.parse(
          await readFile(args[lastFile + 1], 'utf8')
        );

        for (const [service, value] of
          Object.entries(override.services)) {
          const rollback =
            value.image.startsWith('ystem-rollback/');

          if (rollback && failRollback) {
            throw new Error('Rollback failed');
          }

          running[service] = rollback
            ? tags.get(value.image)
            : newImage;
        }

        return { stdout: '' };
      }
    }

    if (args[0] === 'inspect') {
      const service = services.find(
        s => ids[s] === args.at(-1)
      );

      const output = args[2].includes('{{.Id}}')
        ? `${ids[service]}|${running[service]}|true`
        : `${running[service]}|true`;

      return { stdout: output };
    }

    if (args[0] === 'image' && args[1] === 'tag') {
      tags.set(args[3], args[2]);
      return { stdout: '' };
    }

    if (args[0] === 'image' && args[1] === 'inspect') {
      if (failPrepareOnce && tags.has(args.at(-1))) {
        failPrepareOnce = false;
        return { stdout: newImage };
      }
      return {
        stdout: tags.get(args.at(-1)) ?? newImage
      };
    }

    throw new Error('Unexpected test command');
  }

  const dependencies = {
    runner,
    getHostname: () => 'test-vm',
    wait: async () => {}
  };

  return {
    config, dependencies, running, calls,
    phases, stateDir
  };
}

test('integrated VM deployment verifies new images', async t => {
  const fixture = await setup(t);

  const result = await runVmDeployment(
    fixture.config, fixture.dependencies
  );

  assert.equal(result.status, 'deployed');

  assert.ok(
    Object.values(fixture.running)
      .every(id => id === newImage)
  );

  assert.deepEqual(fixture.phases, [
    'baseline', 'observation'
  ]);
});

test('unhealthy release restores previous images', async t => {
  const fixture = await setup(t, {
    failSmoke: true
  });

  await assert.rejects(
    runVmDeployment(fixture.config, fixture.dependencies),
    /previous release restored/
  );

  assert.ok(
    Object.values(fixture.running)
      .every(id => id === oldImage)
  );

  assert.equal(fixture.phases.at(-1), 'recovery');
});

test('failed rollback preserves pending recovery state', async t => {
  const fixture = await setup(t, {
    failSmoke: true,
    failRollback: true
  });

  await assert.rejects(
    runVmDeployment(fixture.config, fixture.dependencies),
    /VM deployment and rollback failed/
  );

  await access(
    join(fixture.stateDir, 'pending-release.json')
  );
});

test('missing owner approval blocks every Docker operation', async t => {
  const fixture = await setup(t);
  fixture.config.ownerConfirmed = false;

  await assert.rejects(
    runVmDeployment(fixture.config, fixture.dependencies),
    /not authorized/
  );

  assert.equal(fixture.calls.length, 0);
});

test('wrong VM identity blocks deployment', async t => {
  const fixture = await setup(t);
  fixture.config.expectedHostname = 'wrong-server';

  await assert.rejects(
    runVmDeployment(fixture.config, fixture.dependencies),
    /hostname mismatch/
  );

  assert.equal(fixture.calls.length, 0);
});

test('verified deployment clears pending release state', async t => {
  const fixture = await setup(t);

  await runVmDeployment(
    fixture.config, fixture.dependencies
  );

  await assert.rejects(
    access(join(
      fixture.stateDir, 'pending-release.json'
    )),
    { code: 'ENOENT' }
  );
});

test('failed pull can be retried using the identical release ID', async t => {
  const f = await setup(t, { failPullOnce: true });
  const releaseId = f.config.manifest.releaseId;

  await assert.rejects(
    runVmDeployment(f.config, f.dependencies),
    { category: 'IMAGE_PULL_FAILED' }
  );

  assert.equal(f.calls.some(args => args.includes('up')), false);
  assert.deepEqual(await readdir(f.stateDir), []);

  const result = await runVmDeployment(f.config, f.dependencies);
  assert.equal(result.releaseId, releaseId);
  assert.equal(result.status, 'deployed');
});

test('pre-replacement verification failure cleans only its new files', async t => {
  const f = await setup(t, { failPrepareOnce: true });
  const currentPath = join(f.stateDir, 'current-release.json');
  const oldOverride = { services: { frontend: { image: 'old-image' } } };
  await writeFile(currentPath, JSON.stringify(oldOverride), { mode: 0o600 });

  await assert.rejects(
    runVmDeployment(f.config, f.dependencies),
    { category: 'PRE_REPLACEMENT_FAILED' }
  );

  assert.deepEqual(await readdir(f.stateDir), ['current-release.json']);
  assert.deepEqual(JSON.parse(await readFile(currentPath, 'utf8')), oldOverride);
  assert.equal(f.calls.some(args => args.includes('up')), false);

  assert.equal((await runVmDeployment(f.config, f.dependencies)).status, 'deployed');
});

test('pre-existing snapshot is retained and blocks reuse', async t => {
  const f = await setup(t);
  const path = join(f.stateDir,
    `${f.config.environment}-${f.config.manifest.releaseId}.json`);
  await writeFile(path, 'historical snapshot');

  await assert.rejects(
    runVmDeployment(f.config, f.dependencies),
    { category: 'EXISTING_RELEASE_STATE' }
  );
  assert.equal(await readFile(path, 'utf8'), 'historical snapshot');
  assert.equal(f.calls.length, 0);
});

test('uncertain replacement keeps pending state and rejects retry', async t => {
  const f = await setup(t, { timeoutReplacement: true });
  await assert.rejects(
    runVmDeployment(f.config, f.dependencies),
    { category: 'ROLLBACK_FAILED' }
  );
  await access(join(f.stateDir, 'pending-release.json'));
  await access(join(f.stateDir, `${f.config.manifest.releaseId}-candidate.json`));
  const calls = f.calls.length;
  await assert.rejects(
    runVmDeployment(f.config, f.dependencies),
    { category: 'RECOVERY_REQUIRED' }
  );
  assert.equal(f.calls.length, calls);
});

test('success publishes a private, stable current Compose override', async t => {
  const f = await setup(t);
  const path = join(f.stateDir, 'current-release.json');
  await runVmDeployment(f.config, f.dependencies);

  const override = JSON.parse(await readFile(path, 'utf8'));
  for (const [service, source] of Object.entries(serviceMap)) {
    assert.equal(override.services[service].image,
      f.config.manifest.images.staging[source]);
  }
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.equal((await readdir(f.stateDir)).some(s => s.startsWith('.current-')), false);
});

test('verified rollback publishes restored image references for operators', async t => {
  const f = await setup(t, { failSmoke: true });
  const path = join(f.stateDir, 'current-release.json');
  await assert.rejects(
    runVmDeployment(f.config, f.dependencies),
    { category: 'ROLLED_BACK' }
  );

  const active = JSON.parse(await readFile(path, 'utf8'));
  const rollback = JSON.parse(await readFile(join(f.stateDir,
    `${f.config.manifest.releaseId}-rollback.json`), 'utf8'));
  assert.deepEqual(active, rollback);
  assert.ok(Object.values(f.running).every(id => id === oldImage));
  await assert.rejects(access(join(f.stateDir, 'pending-release.json')), { code: 'ENOENT' });
});

test('failed rollback does not publish an unverified active release', async t => {
  const f = await setup(t, { failSmoke: true, failRollback: true });
  const path = join(f.stateDir, 'current-release.json');
  const previous = { services: { frontend: { image: 'previous-image' } } };
  await writeFile(path, JSON.stringify(previous), { mode: 0o600 });
  await assert.rejects(runVmDeployment(f.config, f.dependencies), {
    category: 'ROLLBACK_FAILED'
  });
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), previous);
  await access(join(f.stateDir, 'pending-release.json'));
});

test('existing lock is preserved and reported without Docker operations', async t => {
  const f = await setup(t);
  const path = join(f.stateDir, '.deployment-lock');
  await mkdir(path);
  await assert.rejects(runVmDeployment(f.config, f.dependencies), {
    category: 'LOCK_HELD'
  });
  await access(path);
  assert.equal(f.calls.length, 0);
});

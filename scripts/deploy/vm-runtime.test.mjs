import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp, rm, readFile, access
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
  failRollback = false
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
        return { stdout: '' };
      }

      if (args.includes('up')) {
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

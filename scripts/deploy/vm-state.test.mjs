import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createVmState } from './vm-state.mjs';

const containerId = 'a'.repeat(64);
const imageId = `sha256:${'b'.repeat(64)}`;

async function setup(t) {
  const stateDir = await mkdtemp(
    join(tmpdir(), 'ystem-vm-test-')
  );

  t.after(() =>
    rm(stateDir, { recursive: true, force: true })
  );

  const calls = [];
  let currentImage = imageId;
  let backupImage = imageId;

  const state = createVmState({
    stateDir,
    projectName: 'ystem-staging',
    environment: 'staging',
    releaseId: 'raaaaaaaaaaaa-123-1',
    services: ['middleware'],
    compose: {
      containerIds: async () => [containerId]
    },
    runner: async (command, args) => {
      calls.push({ command, args });

      if (args[0] === 'inspect') {
        return {
          stdout:
            `${containerId}|${currentImage}|true`
        };
      }

      if (args[1] === 'inspect') {
        return { stdout: backupImage };
      }

      return { stdout: '' };
    }
  });

  return {
    state,
    calls,
    changeCurrent: value => {
      currentImage = value;
    },
    changeBackup: value => {
      backupImage = value;
    }
  };
}

test('captures and preserves the running image', async t => {
  const { state, calls } = await setup(t);
  const snapshot = await state.captureBaseline();

  assert.equal(
    snapshot.services.middleware.imageId,
    imageId
  );

  assert.equal(
    calls.some(call =>
      call.args[0] === 'image'
      && call.args[1] === 'tag'
    ),
    true
  );
});

test('persists and reloads the release snapshot', async t => {
  const { state } = await setup(t);
  const snapshot = await state.captureBaseline();

  await state.persistSnapshot(snapshot);

  const restored = await state.readSnapshot();

  assert.equal(
    restored.services.middleware.imageId,
    imageId
  );
});

test('existing snapshots cannot be overwritten', async t => {
  const { state } = await setup(t);
  const snapshot = await state.captureBaseline();

  await state.persistSnapshot(snapshot);

  await assert.rejects(
    state.persistSnapshot(snapshot),
    { code: 'EEXIST' }
  );
});

test('creates a verified rollback override', async t => {
  const { state } = await setup(t);
  const snapshot = await state.captureBaseline();

  const override =
    await state.createRollbackOverride(snapshot);

  assert.equal(
    override.services.middleware.image,
    snapshot.services.middleware.backupImage
  );
});

test('rejects a changed rollback image', async t => {
  const { state, changeBackup } = await setup(t);
  const snapshot = await state.captureBaseline();

  changeBackup(`sha256:${'c'.repeat(64)}`);

  await assert.rejects(
    state.createRollbackOverride(snapshot),
    /Rollback image mismatch/
  );
});

test('verifies the restored baseline image', async t => {
  const { state } = await setup(t);
  const snapshot = await state.captureBaseline();

  assert.equal(
    await state.verifyBaseline(snapshot),
    true
  );
});

test('rejects an incorrectly restored container', async t => {
  const { state, changeCurrent } = await setup(t);
  const snapshot = await state.captureBaseline();

  changeCurrent(`sha256:${'c'.repeat(64)}`);

  await assert.rejects(
    state.verifyBaseline(snapshot),
    /Baseline image mismatch/
  );
});

test('rejects snapshots from another environment', async t => {
  const { state } = await setup(t);
  const snapshot = await state.captureBaseline();

  snapshot.environment = 'production';

  await assert.rejects(
    state.createRollbackOverride(snapshot),
    /Invalid snapshot identity/
  );
});

test('blocks simultaneous deployments', async t => {
  const { state } = await setup(t);

  await state.withLock(async () => {
    await assert.rejects(
      state.withLock(async () => {}),
      /Deployment lock already held/
    );
  });
});

test('releases the lock after a handled failure', async t => {
  const { state } = await setup(t);

  await assert.rejects(
    state.withLock(async () => {
      throw new Error('Simulated failure');
    }),
    /Simulated failure/
  );

  assert.equal(
    await state.withLock(async () => 'ready'),
    'ready'
  );
});

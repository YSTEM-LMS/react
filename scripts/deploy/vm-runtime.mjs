import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { hostname } from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import {
  lstat, open, unlink, rename
} from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  createComposeOverride,
  deployVmRelease
} from './vm-release.mjs';

import { createComposeRunner } from './vm-compose.mjs';
import { createVmState } from './vm-state.mjs';
import { failureCategory, vmFailure } from './vm-diagnostics.mjs';

const execute = promisify(execFile);
const IMAGE_ID = /^sha256:[a-f0-9]{64}$/;
const CONTAINER_ID = /^[a-f0-9]{12,64}$/;

async function requireAbsent(path, category = 'EXISTING_RELEASE_STATE') {
  try {
    await lstat(path);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }

  throw vmFailure(category, `Existing release state: ${path}`);
}

async function writeNew(path, value, onCreated = () => {}) {
  const file = await open(path, 'wx', 0o600);

  try {
    onCreated(path);
    await file.writeFile(JSON.stringify(value, null, 2));
    await file.sync();
  } finally {
    await file.close();
  }
}

export async function runVmDeployment(config, {
  runner = execute,
  getHostname = hostname,
  wait = sleep
} = {}) {
  if (config.enabled !== true
      || config.ownerConfirmed !== true) {
    throw vmFailure('NOT_AUTHORIZED', 'VM deployment is not authorized');
  }

  if (!config.expectedHostname
      || getHostname() !== config.expectedHostname) {
    throw vmFailure('HOST_MISMATCH', 'VM hostname mismatch');
  }

  if (typeof config.smoke !== 'function') {
    throw new Error('Smoke verification is required');
  }

  if (!isAbsolute(config.stateDir ?? '')) {
    throw new Error('Absolute state directory required');
  }

  const directory = await lstat(config.stateDir);

  if (!directory.isDirectory()
      || (directory.mode & 0o077) !== 0) {
    throw new Error('Private state directory required');
  }

  const {
    manifest, environment, serviceMap,
    projectName, composeFiles, cwd, stateDir
  } = config;

  createComposeOverride(
    manifest, environment, serviceMap
  );

  const services = Object.keys(serviceMap);
  const sources = Object.values(serviceMap);

  for (const required of [
    'middlewareNode',
    'chessServer',
    'stockfishServer',
    'react-ystemandchess'
  ]) {
    if (!sources.includes(required)) {
      throw new Error(`Missing release service: ${required}`);
    }
  }

  if (!['static', 'container'].includes(config.chessclientMode)
      || sources.includes('chessclient')
        !== (config.chessclientMode === 'container')) {
    throw new Error('ChessClient deployment mode mismatch');
  }

  if (services.some(s =>
    /^(mongo|mongodb|nginx|db)$/i.test(s)
  )) {
    throw new Error('Infrastructure services cannot be replaced');
  }

  async function safeRunner(command, args, options) {
    const env = { ...process.env };

    for (const key of Object.keys(env)) {
      if (key.startsWith('COMPOSE_')
          || key === 'DOCKER_HOST'
          || key === 'DOCKER_CONTEXT') {
        delete env[key];
      }
    }

    return runner(command, [
      '--host', 'unix:///var/run/docker.sock',
      ...args
    ], {
      ...options,
      cwd,
      env
    });
  }

  const composeConfig = {
    projectName, composeFiles, cwd,
    runner: safeRunner
  };

  const base = createComposeRunner(composeConfig);

  const baseArgs = [
    'compose', '--project-name', projectName,
    ...composeFiles.flatMap(file => ['-f', file])
  ];

  async function docker(args) {
    const { stdout } = await safeRunner(
      'docker', args, {
        timeout: 120000,
        maxBuffer: 4 * 1024 * 1024
      }
    );

    return stdout.trim();
  }

  async function configHash() {
    const resolved = await docker([
      ...baseArgs, 'config', '--format', 'json'
    ]);

    return createHash('sha256')
      .update(resolved)
      .digest('hex');
  }

  const state = createVmState({
    stateDir,
    projectName,
    environment,
    releaseId: manifest.releaseId,
    services,
    compose: base,
    runner: safeRunner
  });

  const candidatePath = join(
    stateDir, `${manifest.releaseId}-candidate.json`
  );

  const rollbackPath = join(
    stateDir, `${manifest.releaseId}-rollback.json`
  );

  const snapshotPath = join(
    stateDir, `${environment}-${manifest.releaseId}.json`
  );

  const pendingPath = join(stateDir, 'pending-release.json');
  const currentPath = join(stateDir, 'current-release.json');

  // Only the owner-approved base Compose files belong here. The active
  // release override is maintained by this transaction, not a base input.
  if (composeFiles.includes(currentPath)) {
    throw new Error('Current release override cannot be a base Compose file');
  }

  async function syncDirectory() {
    const directory = await open(stateDir, 'r');
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  }

  async function publishCurrent(override) {
    const temporary = join(stateDir, `.current-${randomUUID()}.json`);
    let created = false;

    try {
      await writeNew(temporary, override, () => { created = true; });
      await rename(temporary, currentPath);
      created = false;
      await syncDirectory();
    } finally {
      if (created) await unlink(temporary);
    }
  }

  return state.withLock(async () => {
    await requireAbsent(pendingPath, 'RECOVERY_REQUIRED');
    await requireAbsent(candidatePath);
    await requireAbsent(rollbackPath);
    await requireAbsent(snapshotPath);

    const availableServices = await base.listServices();
    const originalConfigHash = await configHash();

    let baseline;
    let candidate;
    let started = false;
    let uncertain = false;
    let rollbackOverride;
    const created = [];
    const trackCreated = path => created.push(path);

    const candidateIds = Object.create(null);

    async function assertConfigUnchanged() {
      if (await configHash() !== originalConfigHash) {
        throw new Error('Compose configuration changed');
      }
    }

    async function current(service) {
      const output = await docker([
        ...baseArgs, 'ps', '--all', '--quiet', service
      ]);

      const ids = output.split(/\r?\n/).filter(Boolean);

      if (ids.length === 0) return null;

      if (ids.length !== 1
          || !CONTAINER_ID.test(ids[0])) {
        throw new Error(`Unexpected containers for ${service}`);
      }

      const result = await docker([
        'inspect', '--format',
        '{{.Image}}|{{.State.Running}}',
        ids[0]
      ]);

      const [imageId, running] = result.split('|');

      if (!IMAGE_ID.test(imageId)) {
        throw new Error(`Invalid image for ${service}`);
      }

      return {
        imageId,
        running: running === 'true'
      };
    }

    async function verifyImages(expected) {
      for (const service of services) {
        const actual = await current(service);

        if (!actual?.running
            || actual.imageId !== expected[service]) {
          throw new Error(
            `Running image verification failed: ${service}`
          );
        }
      }
    }

    async function smoke(phase) {
      await config.smoke({
        environment,
        releaseId: manifest.releaseId,
        phase
      });
    }

    async function verifyWithRetry(expected, phase) {
      let failure;

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await assertConfigUnchanged();
          await verifyImages(expected);
          await smoke(phase);
          await verifyImages(expected);
          return;
        } catch (error) {
          failure = error;
          if (attempt < 2) await wait(5000);
        }
      }

      throw failure;
    }

    function baselineIds() {
      return Object.fromEntries(
        services.map(service => [
          service, baseline.services[service].imageId
        ])
      );
    }

    const operations = {
      async checkBaseline() {
        await smoke('baseline');
      },

      async captureBaseline() {
        baseline = await state.captureBaseline();
        return baseline;
      },

      async persistSnapshot(snapshot) {
        await state.persistSnapshot(snapshot, trackCreated);
      },

      async pullImages(override) {
        await writeNew(candidatePath, override, trackCreated);

        candidate = createComposeRunner({
          ...composeConfig,
          composeFiles: [...composeFiles, candidatePath]
        });

        try {
          await candidate.pullImages(services);
        } catch (error) {
          throw vmFailure('IMAGE_PULL_FAILED', 'Compose image pull failed', error);
        }

        for (const service of services) {
          const id = await docker([
            'image', 'inspect',
            '--format', '{{.Id}}',
            override.services[service].image
          ]);

          if (!IMAGE_ID.test(id)) {
            throw new Error(`Invalid candidate image: ${service}`);
          }

          candidateIds[service] = id;
        }
      },

      async prepareReplacement() {
        await assertConfigUnchanged();
        await verifyImages(baselineIds());
        await state.createRollbackOverride(baseline);

        await writeNew(pendingPath, {
          environment,
          projectName,
          releaseId: manifest.releaseId,
          configHash: originalConfigHash
        }, trackCreated);
        // The pending marker and snapshot must be durable before replacement.
        await syncDirectory();
      },

      async applyRelease() {
        started = true;

        try {
          await candidate.applyRelease(services);
        } catch (error) {
          uncertain = Boolean(
            error.killed
            || error.signal
            || error.code === 'ETIMEDOUT'
          );

          throw new Error('Compose replacement failed', { cause: error });
        }
      },

      async verifyRelease(override) {
        await verifyWithRetry(candidateIds, 'observation');
        await publishCurrent(override);
        await unlink(pendingPath);
      },

      async restoreBaseline(snapshot) {
        if (!started || uncertain) {
          throw new Error(
            'Deployment state uncertain; owner inspection required'
          );
        }

        await assertConfigUnchanged();

        for (const service of services) {
          const actual = await current(service);

          if (actual && ![
            snapshot.services[service].imageId,
            candidateIds[service]
          ].includes(actual.imageId)) {
            throw new Error(
              `Unexpected image drift for ${service}`
            );
          }
        }

        rollbackOverride =
          await state.createRollbackOverride(snapshot);

        await writeNew(rollbackPath, rollbackOverride);

        const rollback = createComposeRunner({
          ...composeConfig,
          composeFiles: [...composeFiles, rollbackPath]
        });

        await rollback.applyRelease(services);
      },

      async verifyBaseline(snapshot) {
        await state.verifyBaseline(snapshot);
        await verifyWithRetry(baselineIds(), 'recovery');
        await publishCurrent(rollbackOverride);
        await unlink(pendingPath);
      }
    };

    try {
      return await deployVmRelease({
        manifest,
        environment,
        serviceMap,
        availableServices,
        enabled: true
      }, operations);
    } catch (error) {
      if (started) throw error;

      // Nothing was replaced. Remove only files exclusively created by
      // this attempt, while still holding the deployment lock. Existing
      // snapshots/pending state and any post-replacement state are retained.
      try {
        for (const path of created.reverse()) await unlink(path);
        if (created.length) await syncDirectory();
      } catch (cleanupError) {
        const failure = new AggregateError([error, cleanupError],
          'Pre-replacement cleanup failed; owner inspection required');
        failure.category = 'PRE_REPLACEMENT_CLEANUP_FAILED';
        throw failure;
      }

      if (failureCategory(error) !== 'UNCLASSIFIED_FAILURE') throw error;
      throw vmFailure('PRE_REPLACEMENT_FAILED',
        'VM deployment failed before container replacement', error);
    }
  });
}

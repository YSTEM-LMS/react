import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import {
  mkdir, rmdir, open, readFile
} from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
import { vmFailure } from './vm-diagnostics.mjs';

const execute = promisify(execFile);

const IMAGE_ID = /^sha256:[a-f0-9]{64}$/;
const CONTAINER_ID = /^[a-f0-9]{12,64}$/;
const RELEASE_ID = /^r[a-f0-9]{12}-[1-9][0-9]{0,19}-[1-9][0-9]{0,5}$/;
const SERVICE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;

export function createVmState({
  stateDir,
  projectName,
  environment,
  releaseId,
  services,
  compose,
  runner = execute
}) {
  if (!isAbsolute(stateDir ?? '')) {
    throw new Error('Absolute state directory required');
  }

  if (!/^[a-z0-9][a-z0-9_-]*$/.test(projectName ?? '')) {
    throw new Error('Invalid project name');
  }

  if (!['staging', 'production'].includes(environment)) {
    throw new Error('Invalid environment');
  }

  if (!RELEASE_ID.test(releaseId ?? '')) {
    throw new Error('Invalid release ID');
  }

  if (!Array.isArray(services)
      || services.length === 0
      || new Set(services).size !== services.length
      || !services.every(s => SERVICE_NAME.test(s))) {
    throw new Error('Invalid target services');
  }

  const targets = [...services];

  const snapshotPath = join(
    stateDir, `${environment}-${releaseId}.json`
  );

  const lockPath = join(stateDir, '.deployment-lock');

  async function docker(args) {
    const result = await runner('docker', args, {
      timeout: 120000,
      maxBuffer: 1024 * 1024
    });

    return result.stdout.trim();
  }

  function backupTag(service) {
    const key = createHash('sha256')
      .update(`${projectName}:${environment}:${service}`)
      .digest('hex');

    return `ystem-rollback/${key}:${releaseId}`;
  }

  async function inspectService(service) {
    const ids = await compose.containerIds(service);

    if (ids.length !== 1
        || !CONTAINER_ID.test(ids[0])) {
      throw new Error(
        `Expected one running container for ${service}`
      );
    }

    const output = await docker([
      'inspect', '--format',
      '{{.Id}}|{{.Image}}|{{.State.Running}}',
      ids[0]
    ]);

    const [containerId, imageId, running] =
      output.split('|');

    if (!CONTAINER_ID.test(containerId)
        || !containerId.startsWith(ids[0])
        || !IMAGE_ID.test(imageId)
        || running !== 'true') {
      throw new Error(`Invalid baseline for ${service}`);
    }

    return { containerId, imageId };
  }

  function validateSnapshot(snapshot) {
    if (!snapshot
        || snapshot.version !== 1
        || snapshot.projectName !== projectName
        || snapshot.environment !== environment
        || snapshot.releaseId !== releaseId
        || !snapshot.services
        || Object.keys(snapshot.services).length
          !== targets.length) {
      throw new Error('Invalid snapshot identity');
    }

    for (const service of targets) {
      const entry = snapshot.services[service];

      if (!entry
          || !IMAGE_ID.test(entry.imageId)
          || !CONTAINER_ID.test(entry.containerId)
          || entry.backupImage !== backupTag(service)) {
        throw new Error(
          `Invalid snapshot entry for ${service}`
        );
      }
    }

    return snapshot;
  }

  return {
    async withLock(task) {
      try {
        await mkdir(lockPath, { mode: 0o700 });
      } catch (error) {
        if (error.code === 'EEXIST') {
          throw vmFailure('LOCK_HELD', 'Deployment lock already held');
        }
        throw error;
      }

      try {
        return await task();
      } finally {
        await rmdir(lockPath);
      }
    },

    async captureBaseline() {
      const entries = Object.create(null);

      for (const service of targets) {
        const current = await inspectService(service);
        const backupImage = backupTag(service);

        await docker([
          'image', 'tag',
          current.imageId, backupImage
        ]);

        entries[service] = {
          ...current,
          backupImage
        };
      }

      return validateSnapshot({
        version: 1,
        projectName,
        environment,
        releaseId,
        services: entries
      });
    },

    async persistSnapshot(snapshot, onCreated = () => {}) {
      validateSnapshot(snapshot);

      const content = JSON.stringify(snapshot, null, 2);
      const file = await open(
        snapshotPath, 'wx', 0o600
      );

      try {
        onCreated(snapshotPath);
        await file.writeFile(content);
        await file.sync();
      } finally {
        await file.close();
      }

      if (await readFile(snapshotPath, 'utf8')
          !== content) {
        throw new Error('Snapshot verification failed');
      }

      return snapshotPath;
    },

    async readSnapshot() {
      return validateSnapshot(
        JSON.parse(
          await readFile(snapshotPath, 'utf8')
        )
      );
    },

    async createRollbackOverride(snapshot) {
      validateSnapshot(snapshot);

      const overrides = Object.create(null);

      for (const service of targets) {
        const entry = snapshot.services[service];

        const actual = await docker([
          'image', 'inspect',
          '--format', '{{.Id}}',
          entry.backupImage
        ]);

        if (actual !== entry.imageId) {
          throw new Error(
            `Rollback image mismatch for ${service}`
          );
        }

        overrides[service] = {
          image: entry.backupImage
        };
      }

      return { services: overrides };
    },

    async verifyBaseline(snapshot) {
      validateSnapshot(snapshot);

      for (const service of targets) {
        const current = await inspectService(service);

        if (current.imageId
            !== snapshot.services[service].imageId) {
          throw new Error(
            `Baseline image mismatch for ${service}`
          );
        }
      }

      return true;
    }
  };
}

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isAbsolute } from 'node:path';

const execute = promisify(execFile);

export function createComposeRunner({
  projectName,
  composeFiles,
  cwd,
  timeout = 120000,
  pullTimeout = 600000,
  runner = execute
}) {
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(projectName ?? '')) {
    throw new Error('Invalid Compose project name');
  }

  if (!Array.isArray(composeFiles)
      || composeFiles.length === 0
      || !composeFiles.every(file =>
        typeof file === 'string' && isAbsolute(file)
      )) {
    throw new Error('Absolute Compose file paths required');
  }

  if (typeof cwd !== 'string' || !isAbsolute(cwd)) {
    throw new Error('Absolute working directory required');
  }

  if (!Number.isSafeInteger(timeout) || timeout <= 0
      || !Number.isSafeInteger(pullTimeout) || pullTimeout <= 0) {
    throw new Error('Invalid command timeout');
  }

  const baseArgs = [
    'compose',
    '--project-name',
    projectName,
    ...composeFiles.flatMap(file => ['-f', file])
  ];

  async function run(args, commandTimeout = timeout) {
    const result = await runner(
      'docker',
      [...baseArgs, ...args],
      {
        cwd,
        timeout: commandTimeout,
        maxBuffer: 4 * 1024 * 1024
      }
    );

    return result.stdout.trim();
  }

  function validateServices(services) {
    if (!Array.isArray(services)
        || services.length === 0
        || new Set(services).size !== services.length
        || !services.every(service =>
          typeof service === 'string'
          && /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(service)
        )) {
      throw new Error('Invalid target services');
    }
  }

  return {
    async listServices() {
      const output = await run(['config', '--services']);
      return output.split(/\r?\n/).filter(Boolean);
    },

    async pullImages(services) {
      validateServices(services);
      return run(['pull', ...services], pullTimeout);
    },

    async applyRelease(services) {
      validateServices(services);
      return run([
        'up', '-d',
        '--no-deps',
        '--no-build',
        '--pull', 'never',
        '--force-recreate',
        ...services
      ]);
    },

    async containerIds(service) {
      validateServices([service]);
      const output = await run(['ps', '-q', service]);
      return output.split(/\r?\n/).filter(Boolean);
    }
  };
}

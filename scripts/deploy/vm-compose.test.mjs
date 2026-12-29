import test from 'node:test';
import assert from 'node:assert/strict';
import { createComposeRunner } from './vm-compose.mjs';

function setup(stdout = '') {
  const calls = [];

  const compose = createComposeRunner({
    projectName: 'ystem-staging',
    composeFiles: [
      '/tmp/compose.yml',
      '/tmp/release.json'
    ],
    cwd: '/tmp',
    runner: async (command, args, options) => {
      calls.push({ command, args, options });
      return { stdout };
    }
  });

  return { compose, calls };
}

test('lists configured Compose services', async () => {
  const { compose, calls } =
    setup('frontend\nmiddleware\nmongo\n');

  assert.deepEqual(await compose.listServices(), [
    'frontend', 'middleware', 'mongo'
  ]);

  assert.deepEqual(
    calls[0].args.slice(-2),
    ['config', '--services']
  );
});

test('pulls only selected services', async () => {
  const { compose, calls } = setup();

  await compose.pullImages(['frontend', 'middleware']);

  assert.deepEqual(calls[0].args.slice(-3), [
    'pull', 'frontend', 'middleware'
  ]);
});

test('recreates only explicitly selected containers', async () => {
  const { compose, calls } = setup();

  await compose.applyRelease(['frontend']);

  assert.deepEqual(calls[0].args.slice(7), [
    'up', '-d',
    '--no-deps',
    '--no-build',
    '--pull', 'never',
    '--force-recreate',
    'frontend'
  ]);
});

test('rejects empty and unsafe service arguments', async () => {
  const { compose, calls } = setup();

  for (const services of [
    [],
    ['--remove-orphans'],
    ['../invalid'],
    ['frontend', 'frontend']
  ]) {
    await assert.rejects(
      compose.applyRelease(services),
      /Invalid target services/
    );
  }

  assert.equal(calls.length, 0);
});

test('retrieves running container identifiers', async () => {
  const { compose, calls } = setup('abc123\n');

  assert.deepEqual(
    await compose.containerIds('frontend'),
    ['abc123']
  );

  assert.deepEqual(calls[0].args.slice(-3), [
    'ps', '-q', 'frontend'
  ]);
});

test('uses explicit project and Compose file paths', async () => {
  const { compose, calls } = setup();

  await compose.listServices();

  assert.equal(calls[0].command, 'docker');

  assert.deepEqual(calls[0].args.slice(0, 7), [
    'compose',
    '--project-name',
    'ystem-staging',
    '-f', '/tmp/compose.yml',
    '-f', '/tmp/release.json'
  ]);
});

test('rejects invalid project configuration', () => {
  assert.throws(() => createComposeRunner({
    projectName: '--invalid',
    composeFiles: ['/tmp/compose.yml'],
    cwd: '/tmp'
  }), /Invalid Compose project name/);
});

test('allows longer pulls while preserving the replacement timeout', async () => {
  const { compose, calls } = setup();
  await compose.pullImages(['frontend']);
  await compose.applyRelease(['frontend']);
  assert.equal(calls[0].options.timeout, 600000);
  assert.equal(calls[1].options.timeout, 120000);
});

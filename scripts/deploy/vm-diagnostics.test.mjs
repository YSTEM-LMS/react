import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, readFile, stat, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { reportVmFailure, vmFailure } from './vm-diagnostics.mjs';

async function setup(t) {
  const logDir = await mkdtemp(join(tmpdir(), 'ystem-diag-'));
  t.after(() => rm(logDir, { recursive: true, force: true }));
  const messages = [];
  return { logDir, messages, output: message => messages.push(message) };
}

test('records concrete error causes privately and emits only a safe CI category', async t => {
  const f = await setup(t);
  const cause = Object.assign(new Error('registry secret details'), {
    stderr: 'private registry credentials or details',
    stdout: 'must not log stdout',
    code: 1
  });
  const error = vmFailure('IMAGE_PULL_FAILED', 'Compose image pull failed', cause);
  assert.equal(await reportVmFailure(error, f), 'IMAGE_PULL_FAILED');
  assert.equal(f.messages.length, 1);
  assert.match(f.messages[0], /IMAGE_PULL_FAILED/);
  assert.doesNotMatch(f.messages[0], /secret|credentials|registry/);

  const files = await readdir(f.logDir);
  assert.equal(files.length, 1);
  const path = join(f.logDir, files[0]);
  const content = await readFile(path, 'utf8');
  assert.match(content, /registry secret details/);
  assert.match(content, /private registry credentials or details/);
  assert.doesNotMatch(content, /must not log stdout/);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
});

test('records deployment and rollback causes without exposing them to CI', async t => {
  const f = await setup(t);
  const error = Object.assign(new AggregateError([
    new Error('new image failed'),
    new Error('recovery checks failed')
  ], 'VM deployment and rollback failed'), { category: 'ROLLBACK_FAILED' });

  await reportVmFailure(error, f);
  const [file] = await readdir(f.logDir);
  const content = JSON.parse(await readFile(join(f.logDir, file), 'utf8'));
  assert.equal(content.error.errors[0].message, 'new image failed');
  assert.equal(content.error.errors[1].message, 'recovery checks failed');
  assert.match(f.messages[0], /ROLLBACK_FAILED/);
  assert.doesNotMatch(f.messages[0], /new image|recovery checks/);
});

test('reports verified rollback as a distinct failure category', async t => {
  const f = await setup(t);
  await reportVmFailure(vmFailure('ROLLED_BACK', 'previous release restored'), f);
  assert.match(f.messages[0], /\[ROLLED_BACK\]/);
});

test('unsafe or missing diagnostics directory fails without leaking details', async t => {
  const f = await setup(t);
  await chmod(f.logDir, 0o755);
  await reportVmFailure(new Error('sensitive error'), f);
  assert.deepEqual(await readdir(f.logDir), []);
  assert.match(f.messages[0], /diagnostics unavailable/);
  assert.doesNotMatch(f.messages[0], /sensitive error/);
  await reportVmFailure(new Error('sensitive error'), {
    ...f, logDir: join(f.logDir, 'missing')
  });
  assert.match(f.messages[1], /diagnostics unavailable/);
});

test('CLI logs early configuration failures to the independent protected directory', async t => {
  const f = await setup(t);
  const script = fileURLToPath(new URL('./vm-cli.mjs', import.meta.url));
  const missing = join(f.logDir, 'config.json');
  await assert.rejects(
    promisify(execFile)(process.execPath, [script, missing, f.logDir]),
    error => {
      assert.equal(error.code, 1);
      assert.match(error.stderr, /INVALID_CONFIGURATION/);
      assert.doesNotMatch(error.stderr, /config.json|ENOENT/);
      return true;
    }
  );
  const [file] = await readdir(f.logDir);
  const content = await readFile(join(f.logDir, file), 'utf8');
  assert.match(content, /ENOENT/);
  assert.match(content, /config.json/);
});

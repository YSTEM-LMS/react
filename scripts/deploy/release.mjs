import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { httpsUrl, smokeRelease } from './smoke.mjs';

const exec = promisify(execFile);
export const SERVICES = ['middlewareNode', 'chessServer', 'stockfishServer', 'chessclient', 'react-ystemandchess'];
const IMAGE_NAMES = ['middlewarenode', 'chessserver', 'stockfishserver', 'chessclient', 'ystemandchess'];
const IMAGE_PREFIX = 'ghcr.io/ystem-lms/';
const DIGEST = /^sha256:[a-f0-9]{64}$/;
const COMMIT = /^[a-f0-9]{40}$/;
const RELEASE_ID = /^r[a-f0-9]{12}-[1-9][0-9]{0,19}-[1-9][0-9]{0,5}$/;

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function object(value, label) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value), `${label} must be an object`);
  return value;
}

export function validateConfig(value, environment) {
  const config = object(value, 'DEPLOYMENT_CONFIG');
  requireValue(['staging', 'production'].includes(environment) && config.environment === environment,
    'Deployment environment does not match configuration');
  requireValue(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(config.subscriptionId),
    'Invalid subscriptionId');
  requireValue(typeof config.resourceGroup === 'string' && /^[a-zA-Z0-9_.()-]{1,90}$/.test(config.resourceGroup),
    'Invalid resourceGroup');
  requireValue(/^[a-z0-9]{3,24}$/.test(config.storageAccount), 'Invalid storageAccount');
  requireValue(/^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/.test(config.storageContainer) &&
    !config.storageContainer.includes('--'), 'Invalid storageContainer');
  httpsUrl(config.acceptanceUrl, 'acceptanceUrl');
  object(config.apps, 'apps');
  requireValue(Object.keys(config.apps).length === SERVICES.length, 'Exactly five app mappings are required');
  const names = new Set();
  for (const service of SERVICES) {
    const app = object(config.apps[service], service);
    requireValue(typeof app.name === 'string' && /^[a-z][a-z0-9-]{0,30}[a-z0-9]$/.test(app.name) &&
      !app.name.includes('--') && !names.has(app.name), `Invalid or duplicate app name for ${service}`);
    names.add(app.name);
    object(app.probe, `${service}.probe`);
    requireValue(typeof app.probe.path === 'string' && /^\/(?!\/)[a-zA-Z0-9/_-]*$/.test(app.probe.path),
      `Invalid probe path for ${service}`);
    requireValue(Number.isInteger(app.probe.status) && app.probe.status >= 200 && app.probe.status < 300,
      `Invalid probe status for ${service}`);
    requireValue(typeof app.probe.contains === 'string' && app.probe.contains.trim().length > 0,
      `A response marker is required for ${service}`);
  }
  requireValue(typeof config.apps.stockfishServer.socketPath === 'string' &&
    /^\/(?!\/)[a-zA-Z0-9/_.-]+$/.test(config.apps.stockfishServer.socketPath) &&
    !config.apps.stockfishServer.socketPath.split('/').includes('..'), 'Invalid Stockfish socketPath');
  return config;
}

export function validateFrontend(value) {
  const config = object(value, 'Frontend configuration');
  for (const key of ['MIDDLEWARE', 'STOCKFISH_SERVER', 'CHESS_SERVER', 'CHESS_CLIENT']) {
    httpsUrl(config[`REACT_APP_${key}_URL`], `REACT_APP_${key}_URL`);
  }
  requireValue(typeof config.REACT_APP_AGORA_APP_ID === 'string' &&
    /^[a-zA-Z0-9_-]+$/.test(config.REACT_APP_AGORA_APP_ID), 'A public Agora app ID is required');
  return config;
}

export function validateManifest(value) {
  const manifest = object(value, 'Release manifest');
  requireValue(manifest.version === 1 && COMMIT.test(manifest.commit) && RELEASE_ID.test(manifest.releaseId) &&
    manifest.releaseId.startsWith(`r${manifest.commit.slice(0, 12)}`), 'Invalid release identity');
  for (const environment of ['staging', 'production']) {
    const images = object(manifest.images?.[environment], `${environment} images`);
    requireValue(Object.keys(images).length === SERVICES.length, 'Exactly five images are required');
    SERVICES.forEach((service, index) => {
      requireValue(validImage(images[service], index), `Invalid image digest for ${service}`);
    });
  }
  return manifest;
}

function validImage(image, index) {
  return typeof image === 'string' && image.split('@').length === 2 &&
    image.startsWith(`${IMAGE_PREFIX}${IMAGE_NAMES[index]}@`) && DIGEST.test(image.split('@')[1]);
}

export async function az(args) {
  try {
    const { stdout } = await exec('az', [...args, '--only-show-errors', '--output', 'json'], {
      timeout: 120000,
      maxBuffer: 8 * 1024 * 1024,
    });
    return stdout.trim() ? JSON.parse(stdout) : null;
  } catch (error) {
    // Do not log Azure responses: app templates can contain environment secrets.
    const nameIndex = args.indexOf('--name');
    const target = nameIndex === -1 ? '' : ` for ${args[nameIndex + 1]}`;
    throw new Error(`Azure ${args.slice(0, 3).join(' ')}${target} failed (${error.code ?? 'invalid response'}). Inspect Azure diagnostics.`);
  }
}

function appArgs(config, name) {
  return ['--name', name, '--resource-group', config.resourceGroup, '--subscription', config.subscriptionId];
}

function traffic(app) {
  const entries = app.properties?.configuration?.ingress?.traffic;
  requireValue(Array.isArray(entries) && entries.length > 0, 'Explicit revision traffic is required');
  const names = new Set();
  const result = entries.map((entry) => {
    requireValue(entry.latestRevision !== true && !entry.label &&
      typeof entry.revisionName === 'string' && !names.has(entry.revisionName) &&
      Number.isInteger(entry.weight) && entry.weight >= 0 && entry.weight <= 100,
    'Traffic must use unique explicit revisions, not latest or labels');
    names.add(entry.revisionName);
    return { revisionName: entry.revisionName, weight: entry.weight };
  }).filter((entry) => entry.weight > 0);
  requireValue(result.reduce((sum, entry) => sum + entry.weight, 0) === 100, 'Traffic weights must total 100');
  return result.sort((a, b) => a.revisionName.localeCompare(b.revisionName));
}

function sameTraffic(a, b) {
  return JSON.stringify(a) === JSON.stringify(b.map(({ revisionName, weight }) => ({ revisionName, weight }))
    .sort((x, y) => x.revisionName.localeCompare(y.revisionName)));
}

function healthy(revision) {
  return revision.properties?.active === true &&
    revision.properties?.provisioningState === 'Provisioned' &&
    revision.properties?.healthState === 'Healthy' &&
    ['Running', 'Processing', 'RunningAtMaxScale'].includes(revision.properties?.runningState) &&
    Number.isInteger(revision.properties?.replicas) && revision.properties.replicas >= 1;
}

function revisionImage(revision) {
  const containers = revision.properties?.template?.containers;
  requireValue(Array.isArray(containers) && containers.length === 1, 'Only single-container revisions are supported');
  const image = containers[0].image;
  requireValue(typeof image === 'string' && /^[^@\s]+@sha256:[a-f0-9]{64}$/.test(image),
    'Existing revisions must be digest-pinned');
  return image;
}

function origin(fqdn) {
  requireValue(typeof fqdn === 'string' && /^[a-zA-Z0-9.-]+$/.test(fqdn), 'Missing or invalid revision/app FQDN');
  return httpsUrl(`https://${fqdn}`, 'Azure FQDN').origin;
}

function validateApp(app) {
  requireValue(app.properties?.configuration?.activeRevisionsMode === 'Multiple',
    'Multiple-revision mode must be configured by the deployment owner');
  origin(app.properties.configuration.ingress?.fqdn);
  traffic(app);
}

function validateSnapshot(snapshot, config) {
  object(snapshot, 'Recovery snapshot');
  requireValue(snapshot.version === 1 && COMMIT.test(snapshot.commit) && RELEASE_ID.test(snapshot.releaseId) &&
    snapshot.releaseId.startsWith(`r${snapshot.commit.slice(0, 12)}`) &&
    snapshot.environment === config.environment && snapshot.subscriptionId === config.subscriptionId &&
    snapshot.resourceGroup === config.resourceGroup, 'Snapshot identity does not match this environment');
  requireValue(Array.isArray(snapshot.apps) && snapshot.apps.length === SERVICES.length, 'Invalid snapshot app list');
  SERVICES.forEach((service, index) => {
    const app = snapshot.apps[index];
    requireValue(app.service === service && app.name === config.apps[service].name &&
      app.candidate === `${app.name}--${snapshot.releaseId}` &&
      validImage(app.image, index), 'Invalid snapshot app or candidate image');
    requireValue(typeof app.previousLatest === 'string' && app.previousLatest.startsWith(`${app.name}--`),
      'Invalid previous revision identity');
    requireValue(Array.isArray(app.previousTraffic) && app.previousTraffic.length > 0, 'Missing previous traffic');
    const entries = app.previousTraffic;
    requireValue(new Set(entries.map((entry) => entry.revisionName)).size === entries.length &&
      entries.every((entry) => typeof entry.revisionName === 'string' &&
        entry.revisionName.startsWith(`${app.name}--`) && entry.revisionName !== app.candidate &&
        /^[^@\s]+@sha256:[a-f0-9]{64}$/.test(entry.image) &&
        Number.isInteger(entry.weight) && entry.weight > 0 && entry.weight <= 100) &&
      entries.reduce((sum, entry) => sum + entry.weight, 0) === 100, 'Invalid previous revision weights/images');
  });
  return snapshot;
}

async function setTraffic(config, app, entries, azure) {
  await azure(['containerapp', 'ingress', 'traffic', 'set', ...appArgs(config, app.name),
    '--revision-weight', ...entries.map((entry) => `${entry.revisionName}=${entry.weight}`)]);
  const state = await azure(['containerapp', 'show', ...appArgs(config, app.name)]);
  requireValue(sameTraffic(traffic(state), entries), `Traffic verification failed for ${app.name}`);
}

async function revision(config, name, revisionName, azure) {
  return azure(['containerapp', 'revision', 'show', ...appArgs(config, name), '--revision', revisionName]);
}

async function snapshotRelease(config, manifest, azure) {
  const apps = [];
  for (const service of SERVICES) {
    const name = config.apps[service].name;
    const state = await azure(['containerapp', 'show', ...appArgs(config, name)]);
    validateApp(state);
    const previousTraffic = [];
    for (const entry of traffic(state)) {
      requireValue(entry.revisionName.startsWith(`${name}--`), 'Traffic revision belongs to another app');
      const existing = await revision(config, name, entry.revisionName, azure);
      requireValue(healthy(existing), `Previous revision is not healthy: ${entry.revisionName}`);
      requireValue(existing.properties.template.scale?.minReplicas >= 1,
        'Owner must keep baseline revisions warm with minReplicas >= 1');
      previousTraffic.push({ ...entry, image: revisionImage(existing) });
    }
    apps.push({
      service, name, previousTraffic,
      previousLatest: state.properties.latestRevisionName,
      candidate: `${name}--${manifest.releaseId}`,
      image: manifest.images[config.environment][service],
    });
  }
  return validateSnapshot({
    version: 1, environment: config.environment, subscriptionId: config.subscriptionId,
    resourceGroup: config.resourceGroup, commit: manifest.commit, releaseId: manifest.releaseId, apps,
  }, config);
}

async function targetsFor(config, snapshot, azure, candidates = false) {
  const targets = {};
  for (const app of snapshot.apps) {
    const state = candidates
      ? await revision(config, app.name, app.candidate, azure)
      : await azure(['containerapp', 'show', ...appArgs(config, app.name)]);
    targets[app.service] = origin(candidates ? state.properties?.fqdn : state.properties?.configuration?.ingress?.fqdn);
  }
  return targets;
}

async function waitForCandidates(config, snapshot, azure, wait) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const states = await Promise.all(snapshot.apps.map((app) => revision(config, app.name, app.candidate, azure)));
    states.forEach((state, index) => {
      requireValue(state.properties?.provisioningState !== 'Failed' &&
        state.properties?.healthState !== 'Unhealthy' &&
        !['Failed', 'Degraded'].includes(state.properties?.runningState),
      `Candidate failed: ${snapshot.apps[index].name}`);
      requireValue(revisionImage(state) === snapshot.apps[index].image, 'Candidate image differs from release manifest');
    });
    if (states.every(healthy)) return;
    if (attempt < 39) await wait(5000);
  }
  throw new Error('Candidate readiness deadline exceeded');
}

export async function restoreRelease(config, snapshot, {
  azure = az, smoke = smokeRelease,
} = {}) {
  validateConfig(config, config.environment);
  validateSnapshot(snapshot, config);
  // Check every app before reverting any: an old snapshot must not undo a newer
  // deployment or an operator's unrelated revision/traffic change.
  for (const app of snapshot.apps) {
    const state = await azure(['containerapp', 'show', ...appArgs(config, app.name)]);
    validateApp(state);
    requireValue([app.previousLatest, app.candidate].includes(state.properties.latestRevisionName),
      `Newer revision detected for ${app.name}; owner intervention is required`);
    const current = traffic(state);
    requireValue(sameTraffic(current, app.previousTraffic) ||
      sameTraffic(current, [{ revisionName: app.candidate, weight: 100 }]),
    `Unrecognized traffic for ${app.name}; refusing stale recovery`);
    for (const entry of app.previousTraffic) {
      const old = await revision(config, app.name, entry.revisionName, azure);
      requireValue(healthy(old) && revisionImage(old) === entry.image,
        `Recovery revision unavailable or changed: ${entry.revisionName}`);
    }
  }
  const errors = [];
  for (const app of [...snapshot.apps].reverse()) {
    try {
      await setTraffic(config, app, app.previousTraffic, azure);
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length) throw new AggregateError(errors, 'Traffic recovery failed for one or more apps');
  await smoke({
    config, releaseId: snapshot.releaseId, phase: 'recovery',
    targets: await targetsFor(config, snapshot, azure),
  });
}

export async function deployRelease(config, manifest, {
  azure = az, smoke = smokeRelease, persist, wait = sleep,
} = {}) {
  validateConfig(config, config.environment);
  validateManifest(manifest);
  requireValue(typeof persist === 'function', 'Durable snapshot persistence is required');
  const snapshot = await snapshotRelease(config, manifest, azure);
  await smoke({
    config, releaseId: snapshot.releaseId, phase: 'baseline',
    targets: await targetsFor(config, snapshot, azure),
  });
  await persist(snapshot);
  try {
    for (const app of snapshot.apps) {
      const current = await azure(['containerapp', 'show', ...appArgs(config, app.name)]);
      validateApp(current);
      requireValue(current.properties.latestRevisionName === app.previousLatest &&
        sameTraffic(traffic(current), app.previousTraffic), 'App changed since snapshot; refusing deployment');
      const source = [...app.previousTraffic].sort((a, b) => b.weight - a.weight)[0].revisionName;
      await azure(['containerapp', 'revision', 'copy', ...appArgs(config, app.name),
        '--from-revision', source, '--revision-suffix', snapshot.releaseId, '--image', app.image]);
      const after = await azure(['containerapp', 'show', ...appArgs(config, app.name)]);
      requireValue(after.properties.latestRevisionName === app.candidate &&
        sameTraffic(traffic(after), app.previousTraffic), 'Candidate received traffic or revision identity changed');
    }
    await waitForCandidates(config, snapshot, azure, wait);
    await smoke({
      config, releaseId: snapshot.releaseId, phase: 'candidate',
      targets: await targetsFor(config, snapshot, azure, true),
    });
    for (const app of snapshot.apps) {
      const state = await azure(['containerapp', 'show', ...appArgs(config, app.name)]);
      requireValue(state.properties.latestRevisionName === app.candidate &&
        sameTraffic(traffic(state), app.previousTraffic), 'Traffic changed before promotion');
      await setTraffic(config, app, [{ revisionName: app.candidate, weight: 100 }], azure);
      await smoke({
        config, releaseId: snapshot.releaseId, phase: `promoted-${app.service}`,
        targets: await targetsFor(config, snapshot, azure),
      });
    }
    for (let sample = 0; sample < 8; sample++) {
      await wait(15000);
      for (const app of snapshot.apps) {
        const state = await azure(['containerapp', 'show', ...appArgs(config, app.name)]);
        requireValue(state.properties.latestRevisionName === app.candidate &&
          sameTraffic(traffic(state), [{ revisionName: app.candidate, weight: 100 }]),
        'Release traffic or revision changed during observation');
        requireValue(healthy(await revision(config, app.name, app.candidate, azure)), 'Candidate became unhealthy');
      }
      await smoke({
        config, releaseId: snapshot.releaseId, phase: 'observation',
        targets: await targetsFor(config, snapshot, azure),
      });
    }
    return snapshot;
  } catch (failure) {
    try {
      await restoreRelease(config, snapshot, { azure, smoke });
    } catch (recovery) {
      throw new AggregateError([failure, recovery], 'Deployment failed and recovery could not be verified; owner intervention required');
    }
    throw new Error(`Deployment failed; previous traffic restored and recovery checks passed: ${failure.message}`);
  }
}

async function blobSnapshot(config, releaseId, snapshot) {
  requireValue(RELEASE_ID.test(releaseId), 'Invalid recovery release ID');
  const directory = await mkdtemp(join(tmpdir(), 'ystem-release-'));
  const file = join(directory, 'snapshot.json');
  const args = ['--account-name', config.storageAccount, '--container-name', config.storageContainer,
    '--name', `${config.environment}/${releaseId}/snapshot.json`, '--file', file,
    '--auth-mode', 'login', '--subscription', config.subscriptionId];
  try {
    if (snapshot) {
      await writeFile(file, JSON.stringify(snapshot), { mode: 0o600 });
      await az(['storage', 'blob', 'upload', ...args, '--overwrite', 'false']);
      // Verify durable read-back before the first app mutation.
      await az(['storage', 'blob', 'download', ...args, '--overwrite', 'true']);
      requireValue(await readFile(file, 'utf8') === JSON.stringify(snapshot), 'Snapshot read-back mismatch');
      return snapshot;
    }
    await az(['storage', 'blob', 'download', ...args, '--overwrite', 'true']);
    return validateSnapshot(JSON.parse(await readFile(file, 'utf8')), config);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function assertCurrentMain(commit, env = process.env, fetchImpl = fetch) {
  requireValue(COMMIT.test(commit) && /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(env.GITHUB_REPOSITORY) &&
    env.GITHUB_TOKEN, 'GitHub identity/token is required for the stale-release check');
  const response = await fetchImpl(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/git/ref/heads/main`, {
    redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json' },
  });
  requireValue(response.status === 200, 'Unable to verify current main');
  requireValue((await response.json()).object?.sha === commit, 'Release is no longer current main; refusing deployment');
}

async function main(command) {
  const env = process.env;
  if (command === 'validate-build' || command === 'manifest') {
    const staging = validateFrontend(JSON.parse(env.STAGING_FRONTEND_CONFIG || 'null'));
    const production = validateFrontend(JSON.parse(env.PRODUCTION_FRONTEND_CONFIG || 'null'));
    for (const key of ['MIDDLEWARE', 'STOCKFISH_SERVER', 'CHESS_SERVER', 'CHESS_CLIENT']) {
      requireValue(httpsUrl(staging[`REACT_APP_${key}_URL`], 'Staging URL').origin !==
        httpsUrl(production[`REACT_APP_${key}_URL`], 'Production URL').origin,
      'Staging URL origins must differ from production; owner must verify resource isolation');
    }
    requireValue(COMMIT.test(env.RELEASE_COMMIT), 'Invalid release commit');
    if (command === 'validate-build') {
      await assertCurrentMain(env.RELEASE_COMMIT);
      return;
    }
    const digests = JSON.parse(env.IMAGE_DIGESTS || 'null');
    object(digests, 'Build digests');
    const images = {};
    for (const environment of ['staging', 'production']) {
      images[environment] = Object.fromEntries(SERVICES.map((service, index) => {
        const key = service === 'react-ystemandchess' ? `frontend-${environment}` : service;
        requireValue(DIGEST.test(digests[key]), `Missing build digest for ${key}`);
        return [service, `${IMAGE_PREFIX}${IMAGE_NAMES[index]}@${digests[key]}`];
      }));
    }
    const manifest = validateManifest({
      version: 1, commit: env.RELEASE_COMMIT,
      releaseId: `r${env.RELEASE_COMMIT.slice(0, 12)}-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}`,
      images,
    });
    await writeFile('release-manifest.json', JSON.stringify(manifest, null, 2));
    return;
  }
  requireValue(['deploy', 'recover'].includes(command), 'Expected validate-build, manifest, deploy, or recover');
  requireValue(env.DEPLOY_OWNER_SETUP_CONFIRMED === 'true' && env.ACCEPTANCE_TOKEN,
    'Owner setup confirmation and ACCEPTANCE_TOKEN are required');
  const config = validateConfig(JSON.parse(env.DEPLOYMENT_CONFIG || 'null'), env.DEPLOY_ENV);
  if (command === 'deploy') {
    requireValue(env.DEPLOY_ENABLED === 'true', 'Deployment is disabled');
    const manifest = validateManifest(JSON.parse(await readFile('release-manifest.json', 'utf8')));
    await assertCurrentMain(manifest.commit);
    console.log(`Release ${manifest.releaseId}: recovery record ${config.environment}/${manifest.releaseId}/snapshot.json`);
    await deployRelease(config, manifest, {
      persist: (snapshot) => blobSnapshot(config, snapshot.releaseId, snapshot),
    });
    console.log(`Release ${manifest.releaseId} passed deployment and observation checks`);
  } else {
    requireValue(env.RECOVERY_CONFIRMED === 'true', 'Explicit recovery confirmation is required');
    const snapshot = await blobSnapshot(config, env.RECOVERY_RELEASE_ID);
    requireValue(snapshot.releaseId === env.RECOVERY_RELEASE_ID, 'Downloaded snapshot has a different release identity');
    await restoreRelease(config, snapshot);
    console.log(`Recovery verified for ${snapshot.releaseId}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2]).catch((error) => {
    const report = (failure) => {
      console.error(failure.message);
      if (failure instanceof AggregateError) for (const cause of failure.errors) report(cause);
    };
    report(error);
    process.exitCode = 1;
  });
}

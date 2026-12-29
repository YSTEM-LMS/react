import { validateManifest } from './release.mjs';
import { vmFailure } from './vm-diagnostics.mjs';

export function createComposeOverride(
  manifest,
  environment,
  serviceMap
) {
  validateManifest(manifest);

  if (!['staging', 'production'].includes(environment)) {
    throw new Error('Invalid deployment environment');
  }

  if (!serviceMap || typeof serviceMap !== 'object'
      || Array.isArray(serviceMap)) {
    throw new Error('Service mapping is required');
  }

  const images = manifest.images[environment];
  const services = Object.create(null);
  const entries = Object.entries(serviceMap);

  if (entries.length === 0) {
    throw new Error('Service mapping cannot be empty');
  }

  for (const [service, source] of entries) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(service)) {
      throw new Error('Invalid Compose service name');
    }

    if (!Object.hasOwn(images, source)) {
      throw new Error(`Unknown release service: ${source}`);
    }

    services[service] = {
      image: images[source]
    };
  }

  return { services };
}

export function validateServiceMapping(
  serviceMap,
  availableServices
) {
  if (!serviceMap || typeof serviceMap !== 'object'
      || Array.isArray(serviceMap)) {
    throw new Error('Service mapping is required');
  }

  if (!Array.isArray(availableServices)
      || availableServices.length === 0
      || !availableServices.every(
        service => typeof service === 'string'
      )) {
    throw new Error('Available Compose services are required');
  }

  const entries = Object.entries(serviceMap);
  const sources = new Set();

  if (entries.length === 0) {
    throw new Error('Service mapping cannot be empty');
  }

  for (const [service, source] of entries) {
    if (!availableServices.includes(service)) {
      throw new Error(`Unknown Compose service: ${service}`);
    }

    if (sources.has(source)) {
      throw new Error(`Duplicate release service: ${source}`);
    }

    sources.add(source);
  }

  return true;
}

export async function deployVmRelease({
  manifest,
  environment,
  serviceMap,
  availableServices,
  enabled
}, operations) {
  if (enabled !== true) {
    throw new Error('VM deployment is disabled');
  }

  validateServiceMapping(serviceMap, availableServices);

  const override = createComposeOverride(
    manifest, environment, serviceMap
  );

  const requiredOperations = [
    'checkBaseline',
    'captureBaseline',
    'persistSnapshot',
    'pullImages',
    'prepareReplacement',
    'applyRelease',
    'verifyRelease',
    'restoreBaseline',
    'verifyBaseline'
  ];

  for (const name of requiredOperations) {
    if (typeof operations?.[name] !== 'function') {
      throw new Error(`Missing deployment operation: ${name}`);
    }
  }

  await operations.checkBaseline();

  const snapshot = await operations.captureBaseline();

  if (!snapshot || typeof snapshot !== 'object') {
    throw new Error('Valid rollback snapshot is required');
  }

  await operations.persistSnapshot(snapshot);

  await operations.pullImages(override);
  await operations.prepareReplacement(override);

  try {
    await operations.applyRelease(override);
    await operations.verifyRelease(override);
  } catch (deploymentError) {
    try {
      await operations.restoreBaseline(snapshot);
      await operations.verifyBaseline(snapshot);
    } catch (rollbackError) {
      const failure = new AggregateError(
        [deploymentError, rollbackError],
        'VM deployment and rollback failed'
      );
      failure.category = 'ROLLBACK_FAILED';
      throw failure;
    }

    throw vmFailure(
      'ROLLED_BACK',
      'VM deployment failed; previous release restored',
      deploymentError
    );
  }

  return {
    releaseId: manifest.releaseId,
    environment,
    status: 'deployed'
  };
}

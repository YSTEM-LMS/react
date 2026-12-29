import { readFile, lstat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  validateManifest,
  SERVICES
} from './release.mjs';

import {
  httpsUrl,
  checkHttp,
  smokeRelease
} from './smoke.mjs';

import { runVmDeployment } from './vm-runtime.mjs';
import { reportVmFailure, vmFailure } from './vm-diagnostics.mjs';

function validateProbe(probe, label) {
  if (!probe
      || typeof probe.path !== 'string'
      || !/^\/(?!\/)[a-zA-Z0-9/_.-]*$/.test(probe.path)
      || probe.path.split('/').includes('..')
      || probe.status !== 200
      || typeof probe.contains !== 'string'
      || !probe.contains.trim()) {
    throw new Error(`Invalid smoke probe: ${label}`);
  }

  return probe;
}

export async function runVmRequest(
  request,
  config,
  acceptanceToken,
  {
    deploy = runVmDeployment,
    http = checkHttp,
    smoke = smokeRelease
  } = {}
) {
  if (!request || !config
      || !['staging', 'production'].includes(
        request.environment
      )
      || request.environment !== config.environment) {
    throw vmFailure('INVALID_REQUEST', 'Deployment environment mismatch');
  }

  if (config.enabled !== true
      || config.ownerConfirmed !== true) {
    throw vmFailure('NOT_AUTHORIZED', 'VM deployment is not authorized');
  }

  validateManifest(request.manifest);

  if (typeof acceptanceToken !== 'string'
      || !acceptanceToken.trim()) {
    throw new Error('Acceptance token is required');
  }

  const url = httpsUrl(config.publicOrigin, 'Public origin');

  if (url.pathname !== '/') {
    throw new Error('Public origin must not contain a path');
  }

  const origin = url.origin;

  httpsUrl(config.acceptanceUrl, 'Acceptance URL');

  const apps = Object.fromEntries(
    SERVICES.map(service => [
      service,
      {
        probe: validateProbe(
          config.probes?.[service], service
        )
      }
    ])
  );

  const readiness = validateProbe(
    config.probes?.middlewareReadiness,
    'middleware readiness'
  );

  if (!readiness.path.replace(/\/+$/, '').endsWith('/ready')
      || !apps.middlewareNode.probe.path
        .replace(/\/+$/, '').endsWith('/health')) {
    throw new Error('Middleware health and readiness routes required');
  }

  if (typeof config.stockfishSocketPath !== 'string'
      || !/^\/(?!\/)[a-zA-Z0-9/_.-]+$/.test(
        config.stockfishSocketPath
      )
      || config.stockfishSocketPath
        .split('/').includes('..')) {
    throw new Error('Invalid Stockfish socket path');
  }

  apps.stockfishServer.socketPath =
    config.stockfishSocketPath;

  const targets = Object.fromEntries(
    SERVICES.map(service => [service, origin])
  );

  return deploy({
    ...config,
    manifest: request.manifest,
    environment: request.environment,

    async smoke({ releaseId, phase }) {
      await http(origin, readiness);

      await smoke({
        config: {
          environment: request.environment,
          acceptanceUrl: config.acceptanceUrl,
          apps
        },
        releaseId,
        phase,
        targets
      }, {
        token: acceptanceToken
      });
    }
  });
}

async function readRequest() {
  const chunks = [];
  let bytes = 0;

  for await (const chunk of process.stdin) {
    const data = Buffer.from(chunk);
    bytes += data.length;

    if (bytes > 1024 * 1024) {
      throw new Error('Deployment request too large');
    }

    chunks.push(data);
  }

  return JSON.parse(
    Buffer.concat(chunks).toString('utf8')
  );
}

async function readConfiguration() {
  const configPath = process.argv[2]
    ?? '/etc/ystem-deploy/config.json';

  if (!isAbsolute(configPath)) {
    throw new Error('Absolute configuration path required');
  }

  const stat = await lstat(configPath);

  if (!stat.isFile() || (stat.mode & 0o022) !== 0) {
    throw new Error('Unsafe deployment configuration file');
  }

  const config = JSON.parse(
    await readFile(configPath, 'utf8')
  );

  if (!isAbsolute(config.acceptanceTokenFile ?? '')) {
    throw new Error('Acceptance token file required');
  }

  const tokenStat = await lstat(
    config.acceptanceTokenFile
  );

  if (!tokenStat.isFile()
      || (tokenStat.mode & 0o027) !== 0) {
    throw new Error('Unsafe acceptance token file');
  }

  const token = (
    await readFile(config.acceptanceTokenFile, 'utf8')
  ).trim();

  return { config, token };
}

async function main() {
  let config;
  let token;
  let request;

  try {
    ({ config, token } = await readConfiguration());
  } catch (error) {
    throw vmFailure('INVALID_CONFIGURATION',
      'VM configuration or acceptance token could not be loaded', error);
  }

  try {
    request = await readRequest();
    validateManifest(request?.manifest);
  } catch (error) {
    throw vmFailure('INVALID_REQUEST', 'Deployment request is invalid', error);
  }

  const result = await runVmRequest(request, config, token);

  console.log(
    `Verified ${result.environment} release ${result.releaseId}`
  );
}

if (process.argv[1]
    && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(async error => {
    process.exitCode = 1;
    // Independent of the configuration file, so early configuration
    // failures also have a diagnostics destination.
    await reportVmFailure(error, {
      logDir: process.argv[3] ?? '/var/lib/ystem-deploy/diagnostics'
    });
  });
}

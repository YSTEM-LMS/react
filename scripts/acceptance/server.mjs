import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';

import {
  validateTargets
} from './checks.mjs';

const MAX_BODY_BYTES = 16384;

const PHASES = new Set([
  'baseline',
  'candidate',
  'observation',
  'recovery',
  'promoted-middlewareNode',
  'promoted-chessServer',
  'promoted-stockfishServer',
  'promoted-chessclient',
  'promoted-react-ystemandchess'
]);

function digest(value) {
  return createHash('sha256').update(value).digest();
}

function authorized(header, token) {
  if (typeof header !== 'string') return false;

  return timingSafeEqual(
    digest(header),
    digest(`Bearer ${token}`)
  );
}

function respond(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });

  res.end(JSON.stringify(data));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;

    if (size > MAX_BODY_BYTES) {
      throw new Error('Request too large');
    }

    chunks.push(chunk);
  }

  return JSON.parse(
    Buffer.concat(chunks).toString('utf8')
  );
}

export function validateRequest(data) {
  if (!data || typeof data !== 'object' ||
      Array.isArray(data) ||
      data.environment !== 'staging' ||
      typeof data.releaseId !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(data.releaseId) ||
      !PHASES.has(data.phase)) {
    throw new Error('Invalid acceptance request');
  }

  validateTargets(data.targets);

  return {
    environment: data.environment,
    releaseId: data.releaseId,
    phase: data.phase,
    targets: data.targets
  };
}

export function createAcceptanceServer({ token } = {}) {
  if (typeof token !== 'string' ||
      token.trim().length < 32) {
    throw new Error('Secure acceptance token required');
  }

  return createServer({
    requestTimeout: 10000,
    headersTimeout: 5000,
    maxHeaderSize: 8192
  }, async (req, res) => {
    if (req.url !== '/acceptance') {
      return respond(res, 404, {
        healthy: false
      });
    }

    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');

      return respond(res, 405, {
        healthy: false
      });
    }

    if (!authorized(req.headers.authorization, token)) {
      return respond(res, 401, {
        healthy: false
      });
    }

    const contentType = req.headers['content-type']
      ?.split(';')[0].trim().toLowerCase();

    if (contentType !== 'application/json') {
      return respond(res, 415, {
        healthy: false
      });
    }

    let request;

    try {
      request = validateRequest(await readBody(req));
    } catch {
      if (!res.destroyed) {
        return respond(res, 400, {
          healthy: false,
          error: 'Invalid acceptance request'
        });
      }

      return;
    }

    // Deliberately fail closed until every mandatory
    // acceptance check is implemented and verified.
    return respond(res, 503, {
      healthy: false,
      environment: request.environment,
      releaseId: request.releaseId,
      phase: request.phase,
      error: 'Acceptance verification incomplete'
    });
  });
}

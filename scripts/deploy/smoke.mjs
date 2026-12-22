import { createRequire } from 'node:module';

export function httpsUrl(value, label) {
  if (typeof value !== 'string') throw new Error(`${label} must be an HTTPS URL`);
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash ||
      url.search || url.hostname.endsWith('.invalid')) {
    throw new Error(`${label} must be HTTPS without credentials, query, or fragment`);
  }
  return url;
}

export async function checkHttp(origin, probe, fetchImpl = fetch) {
  const url = new URL(probe.path, httpsUrl(origin, 'Probe origin'));
  const response = await fetchImpl(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (response.status !== probe.status) {
    throw new Error(`HTTP probe ${probe.path} returned ${response.status}, expected ${probe.status}`);
  }
  const body = await response.text();
  if (body.length > 1024 * 1024 || !body.includes(probe.contains)) {
    throw new Error(`HTTP probe ${probe.path} did not contain its required marker`);
  }
}

function socketEvent(socket, event, send, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const failures = ['connect_error', 'disconnect', 'session-error', 'evaluation-error'];
    const cleanup = () => {
      clearTimeout(timer);
      socket.off(event, success);
      for (const failure of failures) socket.off(failure, fail);
    };
    const success = (payload) => {
      cleanup();
      resolve(payload);
    };
    const fail = () => {
      cleanup();
      reject(new Error(`Stockfish failed while awaiting ${event}`));
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Stockfish timed out awaiting ${event}`));
    }, timeoutMs);
    socket.once(event, success);
    for (const failure of failures) socket.once(failure, fail);
    try {
      send();
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

export async function checkEngine(origin, socketPath, dependencies = {}) {
  const require = createRequire(new URL('../../stockfishServer/package.json', import.meta.url));
  const { io } = dependencies.io ? dependencies : require('socket.io-client');
  const { Chess } = require('chess.js');
  const socket = io(httpsUrl(origin, 'Stockfish origin').origin, {
    path: socketPath,
    transports: ['websocket'],
    autoConnect: false,
    reconnection: false,
    timeout: 10000,
  });
  try {
    await socketEvent(socket, 'connect', () => socket.connect());
    const game = new Chess();
    const started = await socketEvent(socket, 'session-started', () => {
      socket.emit('start-session', { sessionType: 'ci', fen: game.fen() });
    });
    if (started?.success !== true) throw new Error('Stockfish session was not started');
    const result = await socketEvent(socket, 'evaluation-complete', () => {
      socket.emit('evaluate-fen', { fen: game.fen(), move: '', level: 1 });
    });
    if (result?.mode !== 'move' || typeof result.move !== 'string' ||
        !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(result.move)) {
      throw new Error('Stockfish did not return a UCI move');
    }
    const move = game.move({
      from: result.move.slice(0, 2),
      to: result.move.slice(2, 4),
      ...(result.move.length === 5 ? { promotion: result.move[4] } : {}),
    });
    if (!move || result.newFEN !== game.fen()) {
      throw new Error('Stockfish move or resulting FEN was invalid');
    }
    const ended = await socketEvent(socket, 'session-ended', () => socket.emit('end-session'));
    if (ended?.success !== true) throw new Error('Stockfish session cleanup was not acknowledged');
  } finally {
    socket.disconnect();
  }
}

export async function smokeRelease({ config, releaseId, phase, targets }, {
  fetchImpl = fetch,
  engine = checkEngine,
  token = process.env.ACCEPTANCE_TOKEN,
} = {}) {
  if (!token) throw new Error('ACCEPTANCE_TOKEN is required');
  await Promise.all(Object.entries(config.apps).map(async ([service, app]) => {
    if (!targets[service]) throw new Error(`Missing smoke target for ${service}`);
    await checkHttp(targets[service], app.probe, fetchImpl);
  }));
  await engine(targets.stockfishServer, config.apps.stockfishServer.socketPath);

  // The owner-operated acceptance service exercises authenticated user journeys
  // and monitors the environment; an HTTP homepage check cannot replace it.
  const response = await fetchImpl(httpsUrl(config.acceptanceUrl, 'Acceptance URL'), {
    method: 'POST',
    redirect: 'error',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ environment: config.environment, releaseId, phase, targets }),
    signal: AbortSignal.timeout(60000),
  });
  if (response.status !== 200) throw new Error(`Acceptance service returned ${response.status}`);
  const result = await response.json();
  if (result.healthy !== true || result.releaseId !== releaseId ||
      result.environment !== config.environment || result.phase !== phase) {
    throw new Error('Acceptance service did not confirm this release, environment, and phase');
  }
}

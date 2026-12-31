
const MAX_RESPONSE_BYTES = 1024 * 1024;

export async function readBoundedJson(response) {
  if (!response.body) {
    throw new Error('Missing API response body');
  }

  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      size += value.byteLength;

      if (size > MAX_RESPONSE_BYTES) {
        throw new Error('API response too large');
      }

      chunks.push(Buffer.from(value));
    }

    return JSON.parse(
      Buffer.concat(chunks).toString('utf8')
    );
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

const STAGING_ORIGIN = 'https://staging.ystemandchess.com';

export const SERVICES = [
  'middlewareNode',
  'chessServer',
  'stockfishServer',
  'chessclient',
  'react-ystemandchess'
];

export function validateTargets(targets) {
  if (!targets || typeof targets !== 'object' ||
      Array.isArray(targets) ||
      Object.keys(targets).length !== SERVICES.length) {
    throw new Error('Invalid acceptance targets');
  }

  for (const service of SERVICES) {
    if (targets[service] !== STAGING_ORIGIN) {
      throw new Error('Unapproved acceptance target');
    }
  }

  return STAGING_ORIGIN;
}

export async function checkAuthentication({
  targets,
  username,
  password,
  fetchImpl = fetch,
  includeLessons = false
}) {
  const origin = validateTargets(targets);

  if (typeof username !== 'string' || !username.trim() ||
      typeof password !== 'string' || !password) {
    throw new Error('Synthetic account credentials required');
  }

  const signal = AbortSignal.timeout(20000);

  async function request(path, options = {}, expected = 200) {
    const response = await fetchImpl(
      `${origin}/middleware${path}`,
      {
        ...options,
        redirect: 'error',
        signal
      }
    );

    if (response.status !== expected) {
      await response.body?.cancel();
      throw new Error('Authentication check failed');
    }

    return response;
  }

  const anonymous = await request('/user/me', {}, 401);
  await anonymous.body?.cancel();

  const login = await request('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password })
  });

  const { token } = await readBoundedJson(login);

  if (typeof token !== 'string' || !token.trim()) {
    throw new Error('Authentication token missing');
  }

  const headers = {
    authorization: `Bearer ${token}`
  };

  const validation = await request('/auth/validate', {
    method: 'POST',
    headers
  });

  await validation.body?.cancel();

  const identity = await request('/user/me', { headers });
  const user = await readBoundedJson(identity);

  if (user.username !== username) {
    throw new Error('Synthetic account identity mismatch');
  }

  return {
    authentication: true,
    sessionValidation: true,
    identity: true,
    ...(includeLessons
      ? await checkLessons({ targets, token, fetchImpl })
      : {})
  };
}

export async function checkLessons({
  targets,
  token,
  fetchImpl = fetch
}) {
  const origin = validateTargets(targets);

  if (typeof token !== 'string' || !token.trim()) {
    throw new Error('Lesson authentication required');
  }

  const signal = AbortSignal.timeout(15000);

  async function request(path) {
    const response = await fetchImpl(
      `${origin}/middleware${path}`,
      {
        headers: {
          authorization: `Bearer ${token}`
        },
        redirect: 'error',
        signal
      }
    );

    if (response.status !== 200) {
      await response.body?.cancel();
      throw new Error('Lesson request failed');
    }

    return readBoundedJson(response);
  }

  const total = await request(
    '/lessons/getTotalPieceLesson?piece=pawn'
  );

  if (!Number.isInteger(total) || total < 1) {
    throw new Error('Invalid lesson count');
  }

  const lesson = await request(
    '/lessons/getLesson?piece=pawn&lessonNum=1'
  );

  if (!lesson || typeof lesson !== 'object' ||
      Array.isArray(lesson) ||
      Object.keys(lesson).length === 0) {
    throw new Error('Invalid lesson content');
  }

  const progress = await request(
    '/lessons/getCompletedLessonCount?piece=pawn'
  );

  if (!Number.isInteger(progress) ||
      progress < 1 ||
      progress > total) {
    throw new Error('Invalid lesson progress');
  }

  return {
    lessonLoading: true,
    lessonProgress: false,
    lessonProgressResponse: true
  };
}

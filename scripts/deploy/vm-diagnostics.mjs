import { lstat, open } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
import { randomUUID } from 'node:crypto';

const categories = new Set([
  'NOT_AUTHORIZED',
  'HOST_MISMATCH',
  'LOCK_HELD',
  'RECOVERY_REQUIRED',
  'EXISTING_RELEASE_STATE',
  'INVALID_CONFIGURATION',
  'INVALID_REQUEST',
  'IMAGE_PULL_FAILED',
  'PRE_REPLACEMENT_FAILED',
  'PRE_REPLACEMENT_CLEANUP_FAILED',
  'ROLLED_BACK',
  'ROLLBACK_FAILED'
]);

export function vmFailure(category, message, cause) {
  const error = new Error(message, { cause });
  error.category = category;
  return error;
}

export function failureCategory(error) {
  return categories.has(error?.category)
    ? error.category : 'UNCLASSIFIED_FAILURE';
}

// Record the actual error and nested causes only in the protected VM log.
// Never serialize the request, environment, command stdout or whole error object.
function describe(error, depth = 0) {
  if (depth >= 6) return { message: 'Further causes omitted' };

  const record = {
    message: String(error?.message ?? error).slice(0, 16000),
    category: failureCategory(error)
  };

  for (const key of ['code', 'signal', 'stack', 'stderr']) {
    if (typeof error?.[key] === 'string'
        || (key === 'code' && typeof error?.[key] === 'number')) {
      record[key] = String(error[key]).slice(0, 16000);
    }
  }

  if (error?.cause !== undefined) {
    record.cause = describe(error.cause, depth + 1);
  }

  if (error instanceof AggregateError) {
    record.errors = error.errors.slice(0, 5)
      .map(cause => describe(cause, depth + 1));
  }

  return record;
}

export async function reportVmFailure(error, {
  logDir,
  output = message => console.error(message)
}) {
  const category = failureCategory(error);

  try {
    if (typeof logDir !== 'string' || !isAbsolute(logDir)) {
      throw new Error('Absolute diagnostics directory required');
    }

    const directory = await lstat(logDir);

    if (!directory.isDirectory()
        || (directory.mode & 0o077) !== 0
        || directory.uid !== process.getuid()) {
      throw new Error('Private owner-only diagnostics directory required');
    }

    // A unique, exclusive file avoids following symlinks or
    // overwriting another deployment's diagnostic.
    const file = await open(
      join(logDir, `failure-${randomUUID()}.json`),
      'wx', 0o600
    );

    try {
      await file.writeFile(JSON.stringify({
        timestamp: new Date().toISOString(),
        error: describe(error)
      }, null, 2) + '\n');
      await file.sync();
    } finally {
      await file.close();
    }

    output(`VM deployment failed [${category}]. See protected VM diagnostics.`);
  } catch {
    // Never disclose the logging exception or deployment details to CI.
    output(`VM deployment failed [${category}]. Protected diagnostics unavailable; notify the VM owner.`);
  }

  return category;
}

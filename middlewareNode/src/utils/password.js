/**
 * Centralized password hashing.
 *
 * Every account was previously hashed with a single unsalted pass of
 * SHA-384 (routes/auth.js, routes/users.js), duplicated inline at five
 * separate call sites. Unsalted SHA-384 is a fast, general-purpose hash,
 * not a password-storage algorithm: identical passwords produce identical
 * hashes, and it can be brute-forced at billions of guesses/second on a
 * GPU. If the users collection were ever exposed, effectively every
 * password in it would be crackable.
 *
 * New passwords are hashed with bcryptjs (pure JS, no native build step —
 * this repo's Dockerfiles are all `FROM node:alpine` with no build tools
 * installed, and a native bcrypt/argon2 binding would be the first
 * natively-compiled dependency in the stack, which is a real Alpine/musl
 * build risk here, not a hypothetical one).
 *
 * Existing accounts stay on the legacy SHA-384 hash until they log in
 * successfully once, at which point verifyAndMaybeUpgrade() returns an
 * upgraded bcrypt hash for the caller to persist. This migrates the
 * active user base with no forced mass password reset and no downtime.
 * Accounts that never log in again stay on the legacy hash indefinitely —
 * that's a known, deliberate tradeoff of lazy migration, not an oversight;
 * privileged (role === "admin") or long-dormant accounts should be
 * migrated proactively rather than relying on this path alone.
 */

const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const BCRYPT_COST_FACTOR = 10;
const LEGACY_SHA384_HEX_PATTERN = /^[0-9a-f]{96}$/i;

// bcrypt only uses the first 72 bytes of its input and silently ignores
// the rest, so two long passwords that share their first 72 bytes would
// both match the same hash. Longer passwords are rejected instead.
const MAX_PASSWORD_BYTES = 72;
const PASSWORD_TOO_LONG_MESSAGE =
  "Password is too long. Use at most 72 characters (fewer if it includes accented letters or emoji).";

// Compared against when a login can't succeed (unknown username, wrong
// legacy password), so every failed login costs one bcrypt comparison like
// a real one. Without it, response time would reveal which usernames exist.
const DUMMY_BCRYPT_HASH = bcrypt.hashSync("dummy-password-for-timing-only", BCRYPT_COST_FACTOR);

async function spendBcryptTime(plaintext) {
  await bcrypt.compare(typeof plaintext === "string" ? plaintext : "", DUMMY_BCRYPT_HASH);
}

// A password must be non-empty text. Query strings and JSON bodies can also
// deliver numbers, booleans, objects, or an array when a parameter is given
// twice; bcrypt and crypto throw on those, which would surface as a 500.
const PASSWORD_REQUIRED_MESSAGE = "A password is required";

function isValidPasswordInput(plaintext) {
  return typeof plaintext === "string" && plaintext !== "";
}

function isPasswordTooLong(plaintext) {
  return typeof plaintext === "string" && Buffer.byteLength(plaintext, "utf8") > MAX_PASSWORD_BYTES;
}

function legacyHash(plaintext) {
  return crypto.createHash("sha384").update(plaintext).digest("hex");
}

// Constant-time comparison, so response time doesn't depend on how many
// leading characters of the hash matched. isLegacyFormat() guarantees the
// stored hash is 96 characters, the same length as legacyHash() output.
function legacyHashMatches(plaintext, storedHash) {
  return crypto.timingSafeEqual(Buffer.from(legacyHash(plaintext)), Buffer.from(storedHash));
}

function isLegacyFormat(storedHash) {
  return typeof storedHash === "string" && LEGACY_SHA384_HEX_PATTERN.test(storedHash);
}

/**
 * Hash a new or changed password. Always produces a bcrypt hash.
 * Throws for passwords over 72 bytes; routes check isPasswordTooLong()
 * first so the user gets a 400 instead of a server error.
 */
async function hashPassword(plaintext) {
  if (!isValidPasswordInput(plaintext)) {
    throw new Error(PASSWORD_REQUIRED_MESSAGE);
  }
  if (isPasswordTooLong(plaintext)) {
    throw new Error(PASSWORD_TOO_LONG_MESSAGE);
  }
  return bcrypt.hash(plaintext, BCRYPT_COST_FACTOR);
}

/**
 * Verifies a plaintext password against a stored hash of either format.
 *
 * Returns { ok, upgradedHash }. When ok is true and upgradedHash is
 * non-null, the caller MUST persist upgradedHash as the account's new
 * password value — that's the migration actually happening.
 */
async function verifyAndMaybeUpgrade(plaintext, storedHash) {
  // A missing or non-text password can never be right. Fail like a wrong
  // password (same timing) instead of letting bcrypt or crypto throw.
  if (!isValidPasswordInput(plaintext)) {
    await spendBcryptTime(plaintext);
    return { ok: false, upgradedHash: null };
  }

  // An account with no usable stored hash can never log in. bcrypt throws on
  // a missing hash, which would otherwise turn into a 500.
  if (typeof storedHash !== "string" || storedHash === "") {
    await spendBcryptTime(plaintext);
    return { ok: false, upgradedHash: null };
  }

  if (isLegacyFormat(storedHash)) {
    const ok = legacyHashMatches(plaintext, storedHash);
    if (!ok) {
      await spendBcryptTime(plaintext);
      return { ok: false, upgradedHash: null };
    }
    // A legacy password over bcrypt's 72-byte limit can't be upgraded
    // without truncating it, so leave that account on the legacy hash.
    if (isPasswordTooLong(plaintext)) {
      return { ok: true, upgradedHash: null };
    }
    const upgradedHash = await hashPassword(plaintext);
    return { ok: true, upgradedHash };
  }

  // bcrypt.compare also ignores everything past byte 72, so a longer
  // password would match a hash made from its first 72 bytes. No bcrypt
  // hash here can come from a longer password (hashPassword rejects
  // them), so anything over the limit is wrong.
  if (isPasswordTooLong(plaintext)) {
    await spendBcryptTime(plaintext);
    return { ok: false, upgradedHash: null };
  }

  const ok = await bcrypt.compare(plaintext, storedHash);
  return { ok, upgradedHash: null };
}

module.exports = {
  hashPassword,
  verifyAndMaybeUpgrade,
  isLegacyFormat,
  isValidPasswordInput,
  isPasswordTooLong,
  spendBcryptTime,
  PASSWORD_REQUIRED_MESSAGE,
  PASSWORD_TOO_LONG_MESSAGE,
};

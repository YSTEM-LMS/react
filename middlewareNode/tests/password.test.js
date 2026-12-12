/**
 * Unit tests for the centralized password-hashing utility
 * (src/utils/password.js). No mocking needed — pure functions.
 */

const {
  hashPassword,
  verifyAndMaybeUpgrade,
  isLegacyFormat,
  isPasswordTooLong,
  PASSWORD_REQUIRED_MESSAGE,
  PASSWORD_TOO_LONG_MESSAGE,
} = require("../src/utils/password");
const crypto = require("crypto");

const legacyHash = (plaintext) => crypto.createHash("sha384").update(plaintext).digest("hex");

describe("utils/password", () => {
  describe("isLegacyFormat", () => {
    test("recognizes a 96-char SHA-384 hex digest as legacy", () => {
      expect(isLegacyFormat(legacyHash("anything"))).toBe(true);
    });

    test("does not recognize a bcrypt hash as legacy", async () => {
      const bcryptHash = await hashPassword("anything");
      expect(isLegacyFormat(bcryptHash)).toBe(false);
    });

    test("does not blow up on non-string input", () => {
      expect(isLegacyFormat(undefined)).toBe(false);
      expect(isLegacyFormat(null)).toBe(false);
    });
  });

  describe("hashPassword", () => {
    test("produces a bcrypt-formatted hash, never the legacy format", async () => {
      const hashed = await hashPassword("correcthorsebatterystaple");
      expect(hashed).toMatch(/^\$2[aby]?\$/);
      expect(isLegacyFormat(hashed)).toBe(false);
    });

    test("produces a different hash each time (salted)", async () => {
      const a = await hashPassword("samepassword");
      const b = await hashPassword("samepassword");
      expect(a).not.toBe(b);
    });
  });

  describe("verifyAndMaybeUpgrade — legacy stored hash", () => {
    test("correct password verifies and returns a bcrypt upgrade hash", async () => {
      const stored = legacyHash("mypassword");
      const result = await verifyAndMaybeUpgrade("mypassword", stored);

      expect(result.ok).toBe(true);
      expect(result.upgradedHash).not.toBeNull();
      expect(isLegacyFormat(result.upgradedHash)).toBe(false);
    });

    test("the returned upgrade hash itself verifies the same password", async () => {
      const stored = legacyHash("mypassword");
      const { upgradedHash } = await verifyAndMaybeUpgrade("mypassword", stored);

      const second = await verifyAndMaybeUpgrade("mypassword", upgradedHash);
      expect(second.ok).toBe(true);
      expect(second.upgradedHash).toBeNull();
    });

    test("wrong password fails and offers no upgrade", async () => {
      const stored = legacyHash("mypassword");
      const result = await verifyAndMaybeUpgrade("wrongpassword", stored);

      expect(result.ok).toBe(false);
      expect(result.upgradedHash).toBeNull();
    });
  });

  describe("verifyAndMaybeUpgrade — bcrypt stored hash", () => {
    test("correct password verifies with no further upgrade", async () => {
      const stored = await hashPassword("mypassword");
      const result = await verifyAndMaybeUpgrade("mypassword", stored);

      expect(result.ok).toBe(true);
      expect(result.upgradedHash).toBeNull();
    });

    test("wrong password fails", async () => {
      const stored = await hashPassword("mypassword");
      const result = await verifyAndMaybeUpgrade("wrongpassword", stored);

      expect(result.ok).toBe(false);
      expect(result.upgradedHash).toBeNull();
    });
  });

  describe("72-byte bcrypt limit", () => {
    const at72 = "a".repeat(72);
    const over72 = "a".repeat(73);

    test("isPasswordTooLong counts bytes, not characters", () => {
      expect(isPasswordTooLong(at72)).toBe(false);
      expect(isPasswordTooLong(over72)).toBe(true);
      // "é" is 2 bytes in UTF-8, so 37 of them is 74 bytes.
      expect(isPasswordTooLong("é".repeat(36))).toBe(false);
      expect(isPasswordTooLong("é".repeat(37))).toBe(true);
      expect(isPasswordTooLong(undefined)).toBe(false);
    });

    test("hashPassword accepts exactly 72 bytes and rejects more", async () => {
      await expect(hashPassword(at72)).resolves.toMatch(/^\$2[aby]?\$/);
      await expect(hashPassword(over72)).rejects.toThrow(PASSWORD_TOO_LONG_MESSAGE);
    });

    test("a longer password sharing the first 72 bytes does not match a bcrypt hash", async () => {
      const stored = await hashPassword(at72);

      expect((await verifyAndMaybeUpgrade(at72, stored)).ok).toBe(true);
      expect((await verifyAndMaybeUpgrade(at72 + "EXTRA", stored)).ok).toBe(false);
    });

    test("a legacy password over 72 bytes still logs in but is not upgraded (would be truncated)", async () => {
      const longPassword = "x".repeat(100);
      const result = await verifyAndMaybeUpgrade(longPassword, legacyHash(longPassword));

      expect(result.ok).toBe(true);
      expect(result.upgradedHash).toBeNull();
    });
  });

  describe("verifyAndMaybeUpgrade — missing stored hash", () => {
    test.each([[undefined], [null], [""], [42]])("stored hash %p fails cleanly instead of throwing", async (stored) => {
      await expect(verifyAndMaybeUpgrade("anything", stored)).resolves.toEqual({ ok: false, upgradedHash: null });
    });
  });

  describe("missing or non-text passwords", () => {
    const badInputs = [[undefined], [null], [""], [12345], [true], [["a", "b"]], [{ a: 1 }]];

    test.each(badInputs)("hashPassword rejects %p instead of hashing it", async (input) => {
      await expect(hashPassword(input)).rejects.toThrow(PASSWORD_REQUIRED_MESSAGE);
    });

    test.each(badInputs)("verify fails cleanly for %p against a legacy hash", async (input) => {
      await expect(verifyAndMaybeUpgrade(input, legacyHash("realpassword"))).resolves.toEqual({ ok: false, upgradedHash: null });
    });

    test.each(badInputs)("verify fails cleanly for %p against a bcrypt hash", async (input) => {
      const stored = await hashPassword("realpassword");
      await expect(verifyAndMaybeUpgrade(input, stored)).resolves.toEqual({ ok: false, upgradedHash: null });
    });
  });
});

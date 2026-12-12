/**
 * Integration tests — POST /auth/login
 *
 * Covers the legacy-SHA-384-to-bcrypt upgrade-on-login migration (see
 * src/utils/password.js) and the per-username+IP rate limiter added
 * alongside it. The Users model is mocked so no real DB is needed.
 */

const crypto = require("crypto");

jest.mock("../src/models/users");

const express = require("express");
const request = require("supertest");
const bcrypt = require("bcryptjs");
const Users = require("../src/models/users");
const { hashPassword } = require("../src/utils/password");

const legacyHash = (plaintext) => crypto.createHash("sha384").update(plaintext).digest("hex");

// LOGIN_RATE_LIMIT_MAX is read once at module load time, so set it before
// requiring the route for the rate-limit test to use a small, fast window.
process.env.LOGIN_RATE_LIMIT_MAX = "3";
const authRoute = require("../src/routes/auth");

const app = express();
app.use(express.json());
app.use("/auth", authRoute);

// Same route behind a trusted proxy, so tests can set the caller's IP with
// X-Forwarded-For and check that different IPs get separate limits.
const proxiedApp = express();
proxiedApp.set("trust proxy", true);
proxiedApp.use(express.json());
proxiedApp.use("/auth", authRoute);

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe("POST /auth/login", () => {
  test("400 — unknown username", async () => {
    Users.findOne.mockResolvedValue(null);

    const res = await request(app).post("/auth/login").send({ username: "nobody", password: "whatever" });

    expect(res.status).toBe(400);
  });

  test("400 — wrong password against a legacy SHA-384 hash", async () => {
    Users.findOne.mockResolvedValue({
      username: "alice",
      password: legacyHash("correctpassword"),
      role: "student",
      save: jest.fn(),
    });

    const res = await request(app).post("/auth/login").send({ username: "alice", password: "wrongpassword" });

    expect(res.status).toBe(400);
  });

  test("200 — correct password against a legacy hash logs in AND upgrades the stored hash to bcrypt", async () => {
    const oldHash = legacyHash("correctpassword");
    const foundUser = {
      _id: "user-alice",
      username: "alice",
      password: oldHash,
      role: "student",
      save: jest.fn().mockResolvedValue(undefined),
    };
    Users.findOne.mockResolvedValue(foundUser);
    Users.updateOne.mockResolvedValue({ matchedCount: 1, modifiedCount: 1 });

    const res = await request(app).post("/auth/login").send({ username: "alice", password: "correctpassword" });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();

    // The migration actually happening: the stored hash is replaced with a
    // bcrypt hash, but only if it is still the exact legacy hash that was
    // verified. A password reset that lands while bcrypt is hashing changes
    // the stored hash, so this filter no longer matches and the reset wins.
    expect(Users.updateOne).toHaveBeenCalledTimes(1);
    const [filter, update] = Users.updateOne.mock.calls[0];
    expect(filter).toEqual({ _id: "user-alice", password: oldHash });
    expect(update.$set.password).toMatch(/^\$2[aby]?\$/);
    expect(await bcrypt.compare("correctpassword", update.$set.password)).toBe(true);
    expect(foundUser.save).not.toHaveBeenCalled();
  });

  test("200 — correct password against an already-bcrypt hash logs in and does NOT rewrite it", async () => {
    const bcryptHash = await hashPassword("correctpassword");
    const foundUser = {
      username: "bob",
      password: bcryptHash,
      role: "mentor",
      save: jest.fn().mockResolvedValue(undefined),
    };
    Users.findOne.mockResolvedValue(foundUser);

    const res = await request(app).post("/auth/login").send({ username: "bob", password: "correctpassword" });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(foundUser.save).not.toHaveBeenCalled();
    expect(Users.updateOne).not.toHaveBeenCalled();
    expect(foundUser.password).toBe(bcryptHash);
  });

  test("200 — if saving the upgraded hash fails, the correct password still logs in", async () => {
    const oldHash = legacyHash("correctpassword");
    Users.findOne.mockResolvedValue({ _id: "user-upgrade-fail", username: "upgrade-fail", password: oldHash, role: "student" });
    Users.updateOne.mockRejectedValue(new Error("database unavailable"));
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(app).post("/auth/login").send({ username: "upgrade-fail", password: "correctpassword" });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(Users.updateOne).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith("Password hash upgrade failed:", "database unavailable");
  });

  test("400, not 500 — password sent as a number, boolean, array or object", async () => {
    const bcryptHash = await hashPassword("realpassword");
    const accounts = [
      { _id: "nt-b", username: "nontext-bcrypt", password: bcryptHash, role: "student" },
      { _id: "nt-l", username: "nontext-legacy", password: legacyHash("realpassword"), role: "student" },
    ];
    // Each attempt uses its own IP so the rate limit (3) never interferes.
    let ip = 0;
    for (const account of accounts) {
      Users.findOne.mockResolvedValue(account);
      for (const password of [12345, true, ["realpassword", "x"], { a: 1 }]) {
        ip += 1;
        const res = await request(proxiedApp)
          .post("/auth/login")
          .set("X-Forwarded-For", `192.0.2.${ip}`)
          .send({ username: account.username, password });
        expect(res.status).toBe(400);
      }
    }
    expect(Users.updateOne).not.toHaveBeenCalled();
  });

  test("400, not 500 — account with no stored password", async () => {
    for (const password of [undefined, null, ""]) {
      Users.findOne.mockResolvedValue({ _id: "x", username: "no-password-account", password, role: "student" });
      const res = await request(app)
        .post("/auth/login")
        .send({ username: `no-password-account-${String(password)}`, password: "anything" });
      expect(res.status).toBe(400);
    }
  });

  test("every failed login does one bcrypt comparison, so timing doesn't reveal which usernames exist", async () => {
    const compareSpy = jest.spyOn(bcrypt, "compare");

    // Unknown username.
    Users.findOne.mockResolvedValue(null);
    await request(app).post("/auth/login").send({ username: "timing-unknown", password: "guess" });
    expect(compareSpy).toHaveBeenCalledTimes(1);

    // Known username on a legacy hash, wrong password.
    compareSpy.mockClear();
    Users.findOne.mockResolvedValue({ _id: "t", username: "timing-legacy", password: legacyHash("right"), role: "student" });
    await request(app).post("/auth/login").send({ username: "timing-legacy", password: "wrong" });
    expect(compareSpy).toHaveBeenCalledTimes(1);

    // Known username on a bcrypt hash, wrong password (the real comparison).
    compareSpy.mockClear();
    Users.findOne.mockResolvedValue({ _id: "t2", username: "timing-bcrypt", password: await hashPassword("right"), role: "student" });
    await request(app).post("/auth/login").send({ username: "timing-bcrypt", password: "wrong" });
    expect(compareSpy).toHaveBeenCalledTimes(1);
  });

  test("429 — rate limit trips after repeated attempts for the same username+IP", async () => {
    Users.findOne.mockResolvedValue(null);

    // LOGIN_RATE_LIMIT_MAX was set to 3 above, at module load time.
    const attempts = [1, 2, 3, 4].map(() =>
      request(app).post("/auth/login").send({ username: "target-account", password: "guess" })
    );
    const responses = [];
    for (const attempt of attempts) {
      responses.push(await attempt); // sequential: rate limiting is per-request-order
    }

    expect(responses.slice(0, 3).every((r) => r.status === 400)).toBe(true);
    expect(responses[3].status).toBe(429);
  });

  test("rate limit is scoped per username — a different username from the same caller is unaffected", async () => {
    Users.findOne.mockResolvedValue(null);

    for (let i = 0; i < 3; i++) {
      await request(app).post("/auth/login").send({ username: "exhausted-account", password: "guess" });
    }
    // "exhausted-account" is now over budget; a different username should not be.
    const res = await request(app).post("/auth/login").send({ username: "fresh-account", password: "guess" });

    expect(res.status).toBe(400); // not 429
  });

  test("successful logins don't count toward the rate limit; failed ones still do", async () => {
    const bcryptHash = await hashPassword("rightpassword");
    Users.findOne.mockResolvedValue({ _id: "frequent", username: "frequent-user", password: bcryptHash, role: "student" });
    const attempt = (password) => request(app).post("/auth/login").send({ username: "frequent-user", password });

    // LOGIN_RATE_LIMIT_MAX is 3, so five correct logins in a row would have
    // been blocked if successes counted.
    for (let i = 0; i < 5; i++) {
      expect((await attempt("rightpassword")).status).toBe(200);
    }
    for (let i = 0; i < 3; i++) {
      expect((await attempt("wrongpassword")).status).toBe(400);
    }
    expect((await attempt("wrongpassword")).status).toBe(429);
  });

  test("rate limit is scoped per IP — another IP can still try the same username", async () => {
    Users.findOne.mockResolvedValue(null);
    const attempt = (ip) =>
      request(proxiedApp)
        .post("/auth/login")
        .set("X-Forwarded-For", ip)
        .send({ username: "shared-target", password: "guess" });

    for (let i = 0; i < 3; i++) {
      expect((await attempt("203.0.113.1")).status).toBe(400);
    }
    expect((await attempt("203.0.113.1")).status).toBe(429);

    // A different caller is not locked out by the first caller's guesses.
    expect((await attempt("198.51.100.7")).status).toBe(400);
  });
});

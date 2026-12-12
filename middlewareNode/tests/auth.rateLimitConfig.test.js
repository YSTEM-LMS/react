/**
 * LOGIN_RATE_LIMIT_MAX is read once when routes/auth.js loads, so each case
 * loads a fresh copy of the route with the setting under test.
 */

jest.mock("../src/models/users");

const express = require("express");
const request = require("supertest");

const ORIGINAL = process.env.LOGIN_RATE_LIMIT_MAX;
afterAll(() => {
  if (ORIGINAL === undefined) delete process.env.LOGIN_RATE_LIMIT_MAX;
  else process.env.LOGIN_RATE_LIMIT_MAX = ORIGINAL;
});

function appWithLimit(value) {
  if (value === undefined) delete process.env.LOGIN_RATE_LIMIT_MAX;
  else process.env.LOGIN_RATE_LIMIT_MAX = value;
  let app;
  jest.isolateModules(() => {
    const Users = require("../src/models/users");
    Users.findOne.mockResolvedValue(null); // every attempt is a failed login
    app = express();
    app.use(express.json());
    app.use("/auth", require("../src/routes/auth"));
  });
  return app;
}

async function failedAttemptsBeforeBlocked(app, tries) {
  for (let i = 1; i <= tries; i++) {
    const res = await request(app).post("/auth/login").send({ username: "config-check", password: "wrong" });
    if (res.status === 429) return i - 1;
    expect(res.status).toBe(400);
  }
  return tries;
}

describe("LOGIN_RATE_LIMIT_MAX setting", () => {
  test.each([
    ["unset", undefined],
    ["negative", "-5"],
    ["zero", "0"],
    ["not a number", "abc"],
  ])("%s falls back to the default of 20 failed attempts", async (_label, value) => {
    const app = appWithLimit(value);
    expect(await failedAttemptsBeforeBlocked(app, 21)).toBe(20);
  });

  test("a positive number is used as the limit", async () => {
    const app = appWithLimit("4");
    expect(await failedAttemptsBeforeBlocked(app, 5)).toBe(4);
  });
});

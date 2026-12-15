/**
 * Regression test for the Secure session cookie behind a TLS-terminating
 * proxy. The proxy (production nginx, or Container Apps ingress) speaks HTTPS
 * to the browser and plain HTTP to Express, so Express only knows the request
 * was HTTPS from X-Forwarded-Proto. If the proxy stops sending it,
 * express-session drops Set-Cookie and logins stop sticking.
 *
 * Uses the real cookie options from src/config/sessionCookie.js with a
 * MemoryStore, since server.js can't be imported (it connects to Mongo and
 * listens at module load).
 */

const fs = require("fs");
const path = require("path");
const express = require("express");
const session = require("express-session");
const request = require("supertest");
const { sessionCookieOptions } = require("../src/config/sessionCookie");

function buildApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(
    session({
      secret: "test-secret",
      resave: false,
      saveUninitialized: false,
      cookie: sessionCookieOptions(),
    })
  );
  app.get("/login", (req, res) => {
    req.session.user = "student";
    res.send("ok");
  });
  return app;
}

describe("session cookie behind a TLS-terminating proxy", () => {
  const originalEnv = process.env.NODE_ENV;
  beforeEach(() => {
    process.env.NODE_ENV = "production";
  });
  afterAll(() => {
    process.env.NODE_ENV = originalEnv;
  });

  test("sets a Secure cookie when the proxy forwards X-Forwarded-Proto: https", async () => {
    const res = await request(buildApp())
      .get("/login")
      .set("X-Forwarded-Proto", "https");
    const cookie = (res.headers["set-cookie"] || []).join(";");
    expect(cookie).toMatch(/connect\.sid=/);
    expect(cookie).toMatch(/;\s*Secure/i);
  });

  test("drops the cookie when the proxy omits X-Forwarded-Proto (why the header is required)", async () => {
    const res = await request(buildApp()).get("/login");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  test("local environments still get a cookie over plain HTTP", async () => {
    process.env.NODE_ENV = "development";
    const res = await request(buildApp()).get("/login");
    const cookie = (res.headers["set-cookie"] || []).join(";");
    expect(cookie).toMatch(/connect\.sid=/);
    expect(cookie).not.toMatch(/Secure/i);
  });
});

describe("production nginx forwards X-Forwarded-Proto", () => {
  const conf = fs.readFileSync(
    path.join(__dirname, "../../deploy/prod/nginx.conf"),
    "utf8"
  );

  test("every proxied location sets X-Forwarded-Proto", () => {
    // nginx only inherits proxy_set_header when a location sets none, so each
    // proxy_pass location has to set it itself.
    const blocks = [...conf.matchAll(/location [^{]*\{([^}]*)\}/g)]
      .map((m) => m[1])
      .filter((body) => /proxy_pass/.test(body));
    expect(blocks.length).toBeGreaterThan(0);
    for (const body of blocks) {
      expect(body).toMatch(/proxy_set_header\s+X-Forwarded-Proto\s+\$scheme;/);
    }
  });
});

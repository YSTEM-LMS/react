/**
 * TRUST_PROXY_HOPS decides which X-Forwarded-For entry Express reports as
 * req.ip, which is the key the rate limiters bucket on. These tests pin the
 * parsing, show what a wrong value does, and cover the one-time log that
 * reports the hop count actually seen after a deploy.
 */

const express = require("express");
const request = require("supertest");
const { trustProxyHops, logForwardedHopsOnce } = require("../src/config/trustProxy");

const original = process.env.TRUST_PROXY_HOPS;
afterEach(() => {
  if (original === undefined) delete process.env.TRUST_PROXY_HOPS;
  else process.env.TRUST_PROXY_HOPS = original;
});

describe("trustProxyHops", () => {
  test.each([
    [undefined, 1],
    ["", 1],
    ["abc", 1],
    ["0", 1],
    ["-2", 1],
    ["1", 1],
    ["2", 2],
    ["3", 3],
  ])("TRUST_PROXY_HOPS=%p gives %p", (value, expected) => {
    if (value === undefined) delete process.env.TRUST_PROXY_HOPS;
    else process.env.TRUST_PROXY_HOPS = value;
    expect(trustProxyHops()).toBe(expected);
  });
});

describe("req.ip behind two proxies (Container Apps ingress, then frontend nginx)", () => {
  function appTrusting(hops) {
    const app = express();
    app.set("trust proxy", hops);
    app.get("/ip", (req, res) => res.send(req.ip));
    return app;
  }

  // The ingress appends the client, nginx appends the ingress; the socket
  // peer (supertest, 127.0.0.1) stands in for nginx.
  const chain = "203.0.113.7, 10.0.0.4";

  test("2 hops gives the client address", async () => {
    const res = await request(appTrusting(2)).get("/ip").set("X-Forwarded-For", chain);
    expect(res.text).toBe("203.0.113.7");
  });

  test("1 hop gives the ingress address, so all users share one rate-limit key", async () => {
    const res = await request(appTrusting(1)).get("/ip").set("X-Forwarded-For", chain);
    expect(res.text).toBe("10.0.0.4");
  });

  test("too many hops lets a client spoof its address", async () => {
    const res = await request(appTrusting(3))
      .get("/ip")
      .set("X-Forwarded-For", `198.51.100.1, ${chain}`);
    expect(res.text).toBe("198.51.100.1");
  });
});

describe("logForwardedHopsOnce", () => {
  function setup() {
    const logger = { log: jest.fn(), warn: jest.fn() };
    const app = express();
    app.use(logForwardedHopsOnce(logger));
    app.get("/", (req, res) => res.send("ok"));
    return { app, logger };
  }

  test("skips requests without X-Forwarded-For (health probes)", async () => {
    const { app, logger } = setup();
    await request(app).get("/");
    expect(logger.log).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("logs quietly when the count matches, and only once", async () => {
    process.env.TRUST_PROXY_HOPS = "2";
    const { app, logger } = setup();
    await request(app).get("/").set("X-Forwarded-For", "203.0.113.7, 10.0.0.4");
    await request(app).get("/").set("X-Forwarded-For", "203.0.113.8, 10.0.0.4");
    expect(logger.log).toHaveBeenCalledTimes(1);
    expect(logger.log.mock.calls[0][0]).toMatch(/TRUST_PROXY_HOPS=2.*carried 2 X-Forwarded-For entries/);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("warns with the value to set when the count differs", async () => {
    process.env.TRUST_PROXY_HOPS = "2";
    const { app, logger } = setup();
    await request(app).get("/").set("X-Forwarded-For", "203.0.113.7, 10.0.0.4, 10.0.0.9");
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][0]).toMatch(/set TRUST_PROXY_HOPS=3/);
  });

  test("never logs the addresses themselves", async () => {
    const { app, logger } = setup();
    await request(app).get("/").set("X-Forwarded-For", "203.0.113.7, 10.0.0.4");
    const output = [...logger.log.mock.calls, ...logger.warn.mock.calls].flat().join(" ");
    expect(output).not.toMatch(/203\.0\.113\.7|10\.0\.0\.4/);
  });
});

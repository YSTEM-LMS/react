/**
 * TRUST_PROXY_HOPS decides which X-Forwarded-For entry Express reports as
 * req.ip, which is the key the rate limiters bucket on. These tests pin the
 * parsing, show what a wrong value does, and cover the sampled log that
 * reports the hop counts actually seen after a deploy.
 */

const express = require("express");
const request = require("supertest");
const { trustProxyHops, reportForwardedHops } = require("../src/config/trustProxy");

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

describe("reportForwardedHops", () => {
  const SAMPLE = 5;

  function setup() {
    const logger = { log: jest.fn(), warn: jest.fn() };
    const app = express();
    app.use(reportForwardedHops({ sampleSize: SAMPLE, logger }));
    app.get("/", (req, res) => res.send("ok"));
    return { app, logger };
  }

  // Sends one request per X-Forwarded-For value, in order.
  async function send(app, headers) {
    for (const xff of headers) {
      await request(app).get("/").set("X-Forwarded-For", xff);
    }
  }

  const honest = "203.0.113.7, 10.0.0.4"; // ingress + nginx: 2 entries
  const spoofed = "198.51.100.1, 198.51.100.2, 203.0.113.7, 10.0.0.4"; // client added 2

  const allOutput = (logger) =>
    [...logger.log.mock.calls, ...logger.warn.mock.calls].flat().join(" ");

  test("logs nothing until the sample is complete", async () => {
    const { app, logger } = setup();
    await send(app, Array(SAMPLE - 1).fill(honest));
    expect(logger.log).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("skips requests without X-Forwarded-For (health probes)", async () => {
    const { app, logger } = setup();
    for (let i = 0; i < SAMPLE * 2; i++) await request(app).get("/");
    expect(logger.log).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("reports once, quietly, when the configured value matches", async () => {
    process.env.TRUST_PROXY_HOPS = "2";
    const { app, logger } = setup();
    await send(app, Array(SAMPLE * 2).fill(honest));
    expect(logger.log).toHaveBeenCalledTimes(1);
    expect(logger.log.mock.calls[0][0]).toMatch(/smallest X-Forwarded-For entry count was 2/);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("a spoofed first request does not move the estimate (minimum, not first)", async () => {
    process.env.TRUST_PROXY_HOPS = "2";
    const { app, logger } = setup();
    await send(app, [spoofed, ...Array(SAMPLE - 1).fill(honest)]);
    expect(logger.log.mock.calls[0][0]).toMatch(/count was 2 \(entries: requests = 2: 4, 4: 1\)/);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("never suggests raising the value, even if every sampled request is spoofed", async () => {
    process.env.TRUST_PROXY_HOPS = "2";
    const { app, logger } = setup();
    await send(app, Array(SAMPLE).fill(spoofed));
    expect(logger.warn).not.toHaveBeenCalled();
    expect(allOutput(logger)).not.toMatch(/(set|raise|lower)[^.]*TRUST_PROXY_HOPS\s*=\s*4|Lower it to 4/i);
    expect(logger.log.mock.calls[0][0]).toMatch(/only after confirming the proxy chain/);
  });

  test("warns, with the safe value, when the configured value is above the minimum", async () => {
    process.env.TRUST_PROXY_HOPS = "3";
    const { app, logger } = setup();
    await send(app, Array(SAMPLE).fill(honest));
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][0]).toMatch(/choose their own req\.ip.*Lower it to 2\./);
  });

  test("flags mixed routes when honest requests arrive with different counts", async () => {
    process.env.TRUST_PROXY_HOPS = "2";
    const { app, logger } = setup();
    // Some hit the middleware's own public ingress directly (1 entry).
    await send(app, ["203.0.113.9", ...Array(SAMPLE - 1).fill(honest)]);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][0]).toMatch(/more than one route/);
  });

  test("never logs the addresses themselves", async () => {
    const { app, logger } = setup();
    await send(app, [spoofed, ...Array(SAMPLE - 1).fill(honest)]);
    expect(allOutput(logger)).not.toMatch(/203\.0\.113|198\.51\.100|10\.0\.0\.4/);
  });
});

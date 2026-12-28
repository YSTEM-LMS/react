const express = require("express");
const request = require("supertest");

jest.mock("mongoose", () => ({
  connection: {
    readyState: 0,
  },
}));

const mongoose = require("mongoose");
const healthRoutes = require("../src/routes/health");

const app = express();
app.use(healthRoutes);

beforeEach(() => {
  mongoose.connection.readyState = 0;
});

describe("GET /health", () => {
  test("returns HTTP 200 with the expected JSON response", async () => {
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body).toEqual({ status: "ok" });
    expect(res.text).toContain('"status":"ok"');
  });

  test.each([0, 1, 2, 3])(
    "remains healthy with database connection state %i",
    async (state) => {
      mongoose.connection.readyState = state;

      const res = await request(app).get("/health");

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: "ok" });
    }
  );

  test("prevents caching of health responses", async () => {
    const res = await request(app).get("/health");

    expect(res.headers["cache-control"]).toBe("no-store");
  });
});

describe("GET /ready", () => {
  test("returns HTTP 200 when MongoDB is connected", async () => {
    mongoose.connection.readyState = 1;

    const res = await request(app).get("/ready");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
    expect(res.text).toContain('"status":"ok"');
  });

  test.each([0, 2, 3, 99])(
    "returns HTTP 503 with database connection state %i",
    async (state) => {
      mongoose.connection.readyState = state;

      const res = await request(app).get("/ready");

      expect(res.status).toBe(503);
      expect(res.body).toEqual({ status: "unavailable" });
    }
  );

  test("prevents caching of readiness responses", async () => {
    const res = await request(app).get("/ready");

    expect(res.headers["cache-control"]).toBe("no-store");
  });

  test("recovers when MongoDB reconnects", async () => {
    const unavailable = await request(app).get("/ready");
    expect(unavailable.status).toBe(503);

    mongoose.connection.readyState = 1;

    const ready = await request(app).get("/ready");
    expect(ready.status).toBe(200);
  });
});

test("unknown routes still return HTTP 404", async () => {
  const res = await request(app).get("/not-a-route");

  expect(res.status).toBe(404);
});

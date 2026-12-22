/**
 * Exercises GET /health on the real server from src/index.js, since the
 * deployment health checks depend on its exact status code and body.
 */

// Port 0 lets the OS pick a free port, so this can't collide with other suites.
process.env.PORT = "0";

const { once } = require("events");
const request = require("supertest");
const { io: createClient } = require("socket.io-client");
const { server, io } = require("../index");

beforeAll(async () => {
  if (!server.listening) await once(server, "listening");
});

afterAll((done) => {
  io.close(() => done());
});

describe("GET /health", () => {
  test("returns 200 with a JSON ok status", async () => {
    const res = await request(server).get("/health");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body).toEqual({ status: "ok" });
  });

  test("body contains the exact marker the deployment probe looks for", async () => {
    const res = await request(server).get("/health");

    expect(res.text).toContain('"status":"ok"');
  });

  test("does not write probe requests to the request log", async () => {
    const write = jest.spyOn(process.stdout, "write").mockReturnValue(true);
    let output;
    try {
      await request(server).get("/health");
      await request(server).get("/not-a-route");
      output = write.mock.calls.map(([chunk]) => String(chunk)).join("");
    } finally {
      write.mockRestore();
    }

    // The unknown route proves the logger is active and being captured.
    expect(output).toContain("/not-a-route");
    expect(output).not.toContain("/health");
  });

  test("leaves unknown routes returning 404", async () => {
    const res = await request(server).get("/not-a-route");

    expect(res.status).toBe(404);
  });
});

describe("Socket.IO alongside /health", () => {
  test.each(["websocket", "polling"])(
    "starts a game over %s and /health still responds",
    async (transport) => {
      const client = createClient(`http://localhost:${server.address().port}`, {
        transports: [transport],
        forceNew: true,
        reconnection: false,
      });

      try {
        const boardState = new Promise((resolve, reject) => {
          client.once("boardstate", resolve);
          client.once("gameerror", reject);
          client.once("connect_error", reject);
        });
        client.emit(
          "newgame",
          JSON.stringify({
            student: `health-student-${transport}`,
            mentor: `health-mentor-${transport}`,
            role: "student",
          })
        );

        expect(JSON.parse(await boardState).color).toBe("black");

        const res = await request(server).get("/health");
        expect(res.status).toBe(200);
      } finally {
        client.disconnect();
      }
    }
  );
});

const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const path = require("node:path");
const requireChess = createRequire(path.join(process.cwd(), "chessServer/package.json"));
const { io } = requireChess("socket.io-client");

async function validate(target) {
  const url = new URL(target);
  assert.equal(url.protocol, "http:");
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname), "Only loopback test targets are allowed");
  const health = await fetch(new URL("/health", url), { signal: AbortSignal.timeout(10000) });
  assert.equal(health.status, 200);
  assert.match(health.headers.get("content-type"), /application\/json/);
  assert.deepEqual(await health.json(), { status: "ok" });
  console.log("PASS: GET /health returned HTTP 200 and exact JSON");
  const unknown = await fetch(new URL("/not-a-route", url), { signal: AbortSignal.timeout(10000) });
  assert.equal(unknown.status, 404);
  console.log("PASS: unknown routes still return HTTP 404");

  for (const transport of ["websocket", "polling"]) {
    const socket = io(url.origin, { transports: [transport], autoConnect: false, reconnection: false });
    try {
      const board = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${transport} game startup timed out`)), 10000);
        const finish = (error, result) => {
          clearTimeout(timer);
          if (error) reject(error);
          else resolve(result);
        };
        socket.once("connect_error", (error) => finish(error));
        socket.once("gameerror", (error) => finish(new Error(String(error))));
        socket.once("boardstate", (result) => finish(null, JSON.parse(result)));
        socket.once("connect", () => {
          assert.equal(socket.io.engine.transport.name, transport);
          socket.emit("newgame", JSON.stringify({
            student: `runtime-student-${transport}`,
            mentor: `runtime-mentor-${transport}`,
            role: "student",
          }));
        });
        socket.connect();
      });
      assert.equal(board.color, "black");
      assert.equal(typeof board.boardState, "string");
      const response = await fetch(new URL("/health", url), { signal: AbortSignal.timeout(10000) });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { status: "ok" });
      console.log(`PASS: ${transport} connected, started a game, and /health remained HTTP 200`);
    } finally {
      socket.disconnect();
    }
  }
}

module.exports = validate;
if (require.main === module) {
  validate(process.env.TARGET_URL).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

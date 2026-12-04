/**
 * routes/lessons.js — /updateLessonCompletion for lessons that have no
 * progress entry yet.
 *
 * The six basic-piece lessons ("Pawn - It moves forward only", ...) were
 * added to the newLessons catalog but not to models/defaultLessons.js, and
 * the route returned 404 whenever a user's lessonsCompleted array had no
 * entry for the piece. Those lessons loaded but progress could never be
 * saved, and the next lesson never unlocked.
 *
 * Covers: an account created before the lessons were added (the upgraded-
 * database case), a newly registered account, a guest, and a piece that
 * isn't in the catalog. Real Mongo via mongodb-memory-server, matching
 * lessons.currencyEmit.test.js.
 */

const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");

jest.setTimeout(60000);

jest.mock("passport", () => ({
  authenticate: (_strategy, _opts, callback) => (req, res, next) =>
    callback(null, req.__testUser || false, null),
}));

// Currency emit is covered by lessons.currencyEmit.test.js.
jest.mock("../src/services/currencyEvents", () => ({
  emitLessonCompleted: jest.fn().mockResolvedValue(undefined),
}));

const express = require("express");
const request = require("supertest");
const lessonsRouter = require("../src/routes/lessons");
const Users = require("../src/models/users");

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  if (req.headers["x-test-username"]) {
    req.__testUser = {
      _id: new mongoose.Types.ObjectId(),
      username: req.headers["x-test-username"],
    };
  }
  next();
});
app.use("/lessons", lessonsRouter);

const PAWN = "Pawn - It moves forward only";
const PIN = "The Pin Pin it to win it";
// The fields the users schema requires, as a signup provides them.
const newUser = (username) =>
  Users.create({ username, firstName: "New", lastName: "User", password: "hashed", role: "student" });

const BASIC_PIECES = [
  PAWN,
  "Bishop - It moves diagonally",
  "Knight - It moves in an L shape",
  "Rook - It moves in straight lines",
  "Queen - Queen = Rook + Bishop",
  "King - The most important piece",
];

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 30000 } });
  await mongoose.connect(mongod.getUri() + "ystem");
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await mongoose.connection
    .collection("newLessons")
    .insertMany([...BASIC_PIECES, PIN].map((piece) => ({ piece, lessons: [{}, {}] })));
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
});

const users = () => mongoose.connection.collection("users");
const guests = () => mongoose.connection.collection("guest");

function complete({ piece, lessonNum, username, ip }) {
  const req = request(app).get("/lessons/updateLessonCompletion").query({ piece, lessonNum });
  if (username) req.set("x-test-username", username);
  if (ip) req.set("x-forwarded-for", ip);
  return req;
}

async function progressOf(collection, filter) {
  const doc = await collection.findOne(filter);
  return doc.lessonsCompleted;
}

describe("signed-in user created before the basic-piece lessons existed", () => {
  // The default progress array as it was before this fix: no basic pieces,
  // with some real progress already recorded.
  async function seedUpgradedUser(username) {
    await users().insertOne({
      username,
      lessonsCompleted: [
        { piece: "Piece Checkmate 1 Basic checkmates", lessonNumber: 2 },
        { piece: PIN, lessonNumber: 1 },
      ],
    });
  }

  test("completing a basic-piece lesson creates its entry instead of 404", async () => {
    await seedUpgradedUser("olduser");

    const res = await complete({ piece: PAWN, lessonNum: 0, username: "olduser" });
    expect(res.status).toBe(200);

    const progress = await progressOf(users(), { username: "olduser" });
    expect(progress).toEqual([
      { piece: "Piece Checkmate 1 Basic checkmates", lessonNumber: 2 },
      { piece: PIN, lessonNumber: 1 },
      { piece: PAWN, lessonNumber: 1 },
    ]);
  });

  test("the next completion advances the new entry and unlocks the next lesson", async () => {
    await seedUpgradedUser("olduser");
    await complete({ piece: PAWN, lessonNum: 0, username: "olduser" });

    const res = await complete({ piece: PAWN, lessonNum: 1, username: "olduser" });
    expect(res.status).toBe(200);

    const count = await request(app)
      .get("/lessons/getCompletedLessonCount")
      .query({ piece: PAWN })
      .set("x-test-username", "olduser");
    expect(count.body).toBe(2);

    const progress = await progressOf(users(), { username: "olduser" });
    expect(progress.filter((e) => e.piece === PAWN)).toEqual([{ piece: PAWN, lessonNumber: 2 }]);
  });

  test("concurrent first completions add one entry, never a duplicate", async () => {
    await seedUpgradedUser("olduser");

    await Promise.all([
      complete({ piece: PAWN, lessonNum: 0, username: "olduser" }),
      complete({ piece: PAWN, lessonNum: 0, username: "olduser" }),
    ]);

    const progress = await progressOf(users(), { username: "olduser" });
    expect(progress.filter((e) => e.piece === PAWN)).toEqual([{ piece: PAWN, lessonNumber: 1 }]);
  });

  test("existing progress is never lowered or overwritten", async () => {
    await seedUpgradedUser("olduser");

    const res = await complete({ piece: PIN, lessonNum: 0, username: "olduser" });
    expect(res.status).toBe(304);

    const progress = await progressOf(users(), { username: "olduser" });
    expect(progress).toEqual([
      { piece: "Piece Checkmate 1 Basic checkmates", lessonNumber: 2 },
      { piece: PIN, lessonNumber: 1 },
    ]);
  });

  test("a piece that isn't in the lesson catalog still returns 404 and adds nothing", async () => {
    await seedUpgradedUser("olduser");

    const res = await complete({ piece: "pawn", lessonNum: 0, username: "olduser" });
    expect(res.status).toBe(404);

    const progress = await progressOf(users(), { username: "olduser" });
    expect(progress.map((e) => e.piece)).not.toContain("pawn");
    expect(progress).toHaveLength(2);
  });
});

describe("newly registered user", () => {
  test("starts with a progress entry for every basic-piece lesson", async () => {
    const user = await newUser("newuser");
    const pieces = user.lessonsCompleted.map((e) => e.piece);
    for (const piece of BASIC_PIECES) expect(pieces).toContain(piece);
    expect(user.lessonsCompleted.every((e) => e.lessonNumber === 0)).toBe(true);
  });

  test("can save basic-piece progress without a new entry being pushed", async () => {
    const user = await newUser("newuser");
    const before = user.lessonsCompleted.length;

    const res = await complete({ piece: PAWN, lessonNum: 0, username: "newuser" });
    expect(res.status).toBe(200);

    const progress = await progressOf(users(), { username: "newuser" });
    expect(progress).toHaveLength(before);
    expect(progress.find((e) => e.piece === PAWN).lessonNumber).toBe(1);
  });
});

describe("guest", () => {
  test("a new guest can save basic-piece progress", async () => {
    const res = await complete({ piece: PAWN, lessonNum: 0, ip: "203.0.113.7" });
    expect(res.status).toBe(200);

    const progress = await progressOf(guests(), { ip: "203.0.113.7" });
    expect(progress.filter((e) => e.piece === PAWN)).toEqual([{ piece: PAWN, lessonNumber: 1 }]);
  });

  test("a guest record from before the fix gets the missing entry added", async () => {
    await guests().insertOne({
      ip: "203.0.113.8",
      lessonsCompleted: [{ piece: PIN, lessonNumber: 3 }],
    });

    const res = await complete({ piece: PAWN, lessonNum: 0, ip: "203.0.113.8" });
    expect(res.status).toBe(200);

    const progress = await progressOf(guests(), { ip: "203.0.113.8" });
    expect(progress).toEqual([
      { piece: PIN, lessonNumber: 3 },
      { piece: PAWN, lessonNumber: 1 },
    ]);
  });
});

describe("parameter validation", () => {
  test.each([
    ["missing piece", { lessonNum: 0 }],
    ["missing lessonNum", { piece: PAWN }],
    ["empty lessonNum", { piece: PAWN, lessonNum: "" }],
    ["negative lessonNum", { piece: PAWN, lessonNum: -1 }],
    ["fractional lessonNum", { piece: PAWN, lessonNum: 1.5 }],
    ["non-numeric lessonNum", { piece: PAWN, lessonNum: "abc" }],
  ])("%s returns 400 and changes nothing", async (_label, query) => {
    await guests().insertOne({ ip: "203.0.113.9", lessonsCompleted: [] });

    const res = await request(app)
      .get("/lessons/updateLessonCompletion")
      .query(query)
      .set("x-forwarded-for", "203.0.113.9");
    expect(res.status).toBe(400);

    expect(await progressOf(guests(), { ip: "203.0.113.9" })).toEqual([]);
  });

  test("a lesson name containing + and = is saved under its exact name", async () => {
    const QUEEN = "Queen - Queen = Rook + Bishop";
    const res = await complete({ piece: QUEEN, lessonNum: 0, ip: "203.0.113.10" });
    expect(res.status).toBe(200);

    const progress = await progressOf(guests(), { ip: "203.0.113.10" });
    expect(progress.find((e) => e.piece === QUEEN).lessonNumber).toBe(1);
  });
});

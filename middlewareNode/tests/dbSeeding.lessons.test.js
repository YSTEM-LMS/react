/**
 * Regression test: lesson seeding must add any lesson piece that's missing,
 * not only seed when the newLessons collection is empty. A dev database
 * seeded with older lesson names (e.g. on a persistent Mongo volume) has to
 * pick up corrected names on restart, or those lessons stay unavailable.
 *
 * mongoose is fully mocked; only the newLessons collection's calls are
 * checked.
 */

let mockExistingLessonPieces = [];

jest.mock("mongoose", () => {
  const lessons = {
    distinct: jest.fn(async () => mockExistingLessonPieces),
    countDocuments: jest.fn(async () => mockExistingLessonPieces.length),
    insertMany: jest.fn().mockResolvedValue({}),
  };
  const other = {
    createIndex: jest.fn().mockResolvedValue(undefined),
    countDocuments: jest.fn().mockResolvedValue(1),
    findOne: jest.fn().mockResolvedValue(null),
    insertOne: jest.fn().mockResolvedValue({}),
    insertMany: jest.fn().mockResolvedValue({}),
  };
  return {
    connect: jest.fn().mockResolvedValue(undefined),
    connection: {
      db: { collection: jest.fn((name) => (name === "newLessons" ? lessons : other)) },
      collection: jest.fn(() => other),
    },
    __lessons: lessons,
  };
});

const ORIGINAL_NODE_ENV = process.env.NODE_ENV;

beforeEach(() => {
  process.env.NODE_ENV = "development";
  jest.resetModules();
});

afterEach(() => {
  process.env.NODE_ENV = ORIGINAL_NODE_ENV;
});

// The full lesson catalog, written out independently of db.js so a lesson
// accidentally dropped from the seed fails these tests. Must match the
// scenario names the lesson menu sends
// (react-ystemandchess/src/features/lessons/lessons-main/Scenarios.js).
const EXPECTED_LESSONS = [
  "Pawn - It moves forward only",
  "Bishop - It moves diagonally",
  "Knight - It moves in an L shape",
  "Rook - It moves in straight lines",
  "Queen - Queen = Rook + Bishop",
  "King - The most important piece",
  "Piece Checkmate 1 Basic checkmates",
  "Checkmate Pattern 1 Recognize the patterns",
  "Checkmate Pattern 2 Recognize the patterns",
  "Checkmate Pattern 3 Recognize the patterns",
  "Checkmate Pattern 4 Recognize the patterns",
  "Piece checkmates 2 Challenging checkmates",
  "Knight and Bishop Mate interactive lesson",
  "The Pin Pin it to win it",
  "The Skewer Yum - Skewers!",
  "The Fork Use the fork, Luke",
  "Discovered Attacks Including discovered checks",
  "Double Check A very powerfull tactic",
  "Overloaded Pieces They have too much work",
  "Zwischenzug In-between moves",
  "X-Ray Attacking through an enemy piece",
  "Zugzwang Being forced to move",
  "Interference Interpose a piece to great effect",
  "Greek Gift Study the greek gift scrifice",
  "Deflection Distracting a defender",
  "Attraction Lure a piece to bad square",
  "Underpromotion Promote - but not to a queen!",
  "Desperado A piece is lost, but it can still help",
  "Counter Check Respond to a check with a check",
  "Undermining Remove the defending piece",
  "Clearance Get out of the way!",
  "Key Squares Reach the key square",
  "Opposition take the opposition",
  "7th-Rank Rook Pawn Versus a Queen",
  "7th-Rank Rook Pawn And Passive Rook vs Rook",
  "Basic Rook Endgames Lucena and Philidor",
];

// The seed db.js shipped before #272 corrected the names: a lowercase
// "pawn" in place of the six basic-piece lessons, and no Checkmate Pattern,
// Piece checkmates 2 or Knight and Bishop Mate lessons. Dev databases on a
// persistent Mongo volume still hold exactly this.
const LEGACY_SEED = [
  "pawn",
  "Piece Checkmate 1 Basic checkmates",
  "The Pin Pin it to win it",
  "The Skewer Yum - Skewers!",
  "The Fork Use the fork, Luke",
  "Discovered Attacks Including discovered checks",
  "Double Check A very powerfull tactic",
  "Overloaded Pieces They have too much work",
  "Zwischenzug In-between moves",
  "X-Ray Attacking through an enemy piece",
  "Zugzwang Being forced to move",
  "Interference Interpose a piece to great effect",
  "Greek Gift Study the greek gift scrifice",
  "Deflection Distracting a defender",
  "Attraction Lure a piece to bad square",
  "Underpromotion Promote - but not to a queen!",
  "Desperado A piece is lost, but it can still help",
  "Counter Check Respond to a check with a check",
  "Undermining Remove the defending piece",
  "Clearance Get out of the way!",
  "Key Squares Reach the key square",
  "Opposition take the opposition",
  "7th-Rank Rook Pawn Versus a Queen",
  "7th-Rank Rook Pawn And Passive Rook vs Rook",
  "Basic Rook Endgames Lucena and Philidor",
];

// What the legacy database is missing, spelled out rather than derived.
const ADDED_TO_LEGACY = [
  "Pawn - It moves forward only",
  "Bishop - It moves diagonally",
  "Knight - It moves in an L shape",
  "Rook - It moves in straight lines",
  "Queen - Queen = Rook + Bishop",
  "King - The most important piece",
  "Checkmate Pattern 1 Recognize the patterns",
  "Checkmate Pattern 2 Recognize the patterns",
  "Checkmate Pattern 3 Recognize the patterns",
  "Checkmate Pattern 4 Recognize the patterns",
  "Piece checkmates 2 Challenging checkmates",
  "Knight and Bishop Mate interactive lesson",
];

const sorted = (names) => [...names].sort();

async function runSeeding() {
  const mongoose = require("mongoose");
  mongoose.__lessons.insertMany.mockClear();
  const connectDB = require("../src/config/db");
  await connectDB();
  return mongoose.__lessons;
}

function insertedPieces(lessons) {
  return lessons.insertMany.mock.calls.flatMap(([docs]) => docs.map((d) => d.piece));
}

describe("db.js seeding: newLessons", () => {
  test("seeds exactly the full catalog into an empty collection", async () => {
    mockExistingLessonPieces = [];
    const pieces = insertedPieces(await runSeeding());
    expect(pieces).toHaveLength(EXPECTED_LESSONS.length);
    expect(sorted(pieces)).toEqual(sorted(EXPECTED_LESSONS));
  });

  test("upgrades the legacy seed: adds exactly the missing lessons", async () => {
    mockExistingLessonPieces = [...LEGACY_SEED];
    const pieces = insertedPieces(await runSeeding());
    expect(sorted(pieces)).toEqual(sorted(ADDED_TO_LEGACY));
    // The corrected name for the legacy "pawn" lesson is added; the old
    // document is left alone rather than duplicated or renamed.
    expect(pieces).toContain("Pawn - It moves forward only");
    expect(pieces).not.toContain("pawn");
    // Legacy and added names together are the full catalog.
    expect(sorted([...LEGACY_SEED.filter((p) => p !== "pawn"), ...pieces])).toEqual(
      sorted(EXPECTED_LESSONS)
    );
  });

  test("inserts nothing when the full catalog already exists", async () => {
    mockExistingLessonPieces = [...EXPECTED_LESSONS];
    const lessons = await runSeeding();
    expect(lessons.insertMany).not.toHaveBeenCalled();
  });

  test("default progress entries cover every lesson in the catalog", () => {
    // A lesson in the catalog but not in defaultLessons has no progress
    // entry for new users; /updateLessonCompletion has to create it.
    const defaultLessons = require("../src/models/defaultLessons");
    expect(sorted(defaultLessons.map((e) => e.piece))).toEqual(sorted(EXPECTED_LESSONS));
    expect(defaultLessons.every((e) => e.lessonNumber === 0)).toBe(true);
  });
});

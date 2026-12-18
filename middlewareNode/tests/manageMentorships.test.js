/**
 * Real-database tests for services/mentorships.js and the coordinator script
 * scripts/manageMentorships.js.
 *
 * The point of these helpers is keeping both sides of a mentorship link in
 * step (live sessions refuse one-sided links), so they're checked against a
 * real MongoDB rather than mocks.
 */

const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");

jest.setTimeout(60000);

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 30000 } });
  await mongoose.connect(mongod.getUri() + "ystem");
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
});

const {
  linkMentorToStudent,
  assignMentor,
  unassign,
  listMentorships,
} = require("../src/services/mentorships");
const { parseArgs, runCommand } = require("../src/scripts/manageMentorships");

const usersCollection = () => mongoose.connection.collection("users");

async function seed(accounts) {
  await usersCollection().insertMany(
    accounts.map(([username, role, mentorshipUsername = ""]) => ({ username, role, mentorshipUsername }))
  );
}

async function linkOf(username) {
  const doc = await usersCollection().findOne({ username });
  return doc.mentorshipUsername;
}

describe("assignMentor", () => {
  test("links an unmatched mentor and student on both accounts", async () => {
    await seed([["bob", "mentor"], ["alice", "student"]]);

    const result = await assignMentor({ mentorUsername: "bob", studentUsername: "alice" });

    expect(await linkOf("bob")).toBe("alice");
    expect(await linkOf("alice")).toBe("bob");
    expect(result.previousMentor).toBe("");
    expect(result.previousStudent).toBe("");
  });

  test("switching a mentor to a new student releases the old student", async () => {
    await seed([["bob", "mentor", "alice"], ["alice", "student", "bob"], ["cara", "student"]]);

    const result = await assignMentor({ mentorUsername: "bob", studentUsername: "cara" });

    expect(await linkOf("bob")).toBe("cara");
    expect(await linkOf("cara")).toBe("bob");
    expect(await linkOf("alice")).toBe("");
    expect(result.previousStudent).toBe("alice");
  });

  test("refuses a student who already has another mentor, and changes nothing", async () => {
    await seed([["bob", "mentor"], ["dan", "mentor", "alice"], ["alice", "student", "dan"]]);

    await expect(assignMentor({ mentorUsername: "bob", studentUsername: "alice" }))
      .rejects.toMatchObject({ code: "STUDENT_TAKEN" });

    expect(await linkOf("alice")).toBe("dan");
    expect(await linkOf("dan")).toBe("alice");
    expect(await linkOf("bob")).toBe("");
  });

  test("with takeOver, moves the student and releases their old mentor", async () => {
    await seed([["bob", "mentor"], ["dan", "mentor", "alice"], ["alice", "student", "dan"]]);

    const result = await assignMentor({ mentorUsername: "bob", studentUsername: "alice", takeOver: true });

    expect(await linkOf("alice")).toBe("bob");
    expect(await linkOf("bob")).toBe("alice");
    expect(await linkOf("dan")).toBe("");
    expect(result.previousMentor).toBe("dan");
  });

  test("takeOver doesn't clear the old mentor if they've already moved on", async () => {
    // dan now points at someone else; only alice still points at dan.
    await seed([["bob", "mentor"], ["dan", "mentor", "erin"], ["erin", "student", "dan"], ["alice", "student", "dan"]]);

    await assignMentor({ mentorUsername: "bob", studentUsername: "alice", takeOver: true });

    expect(await linkOf("dan")).toBe("erin");
    expect(await linkOf("erin")).toBe("dan");
  });

  test("re-assigning the same pair is a no-op that succeeds", async () => {
    await seed([["bob", "mentor", "alice"], ["alice", "student", "bob"]]);

    const result = await assignMentor({ mentorUsername: "bob", studentUsername: "alice" });

    expect(await linkOf("bob")).toBe("alice");
    expect(await linkOf("alice")).toBe("bob");
    expect(result.previousStudent).toBe("");
  });

  test.each([
    ["the mentor doesn't exist", [["alice", "student"]], "ghost", "alice", "NOT_FOUND"],
    ["the student doesn't exist", [["bob", "mentor"]], "bob", "ghost", "NOT_FOUND"],
    ["the 'mentor' is a student", [["sam", "student"], ["alice", "student"]], "sam", "alice", "NOT_MENTOR"],
    ["the 'student' is a mentor", [["bob", "mentor"], ["dan", "mentor"]], "bob", "dan", "NOT_STUDENT"],
    ["the same user is on both sides", [["bob", "mentor"]], "bob", "bob", "SELF"],
    ["a username is missing", [["bob", "mentor"]], "bob", "", "MISSING"],
  ])("refuses when %s", async (_label, accounts, mentor, student, code) => {
    await seed(accounts);

    await expect(assignMentor({ mentorUsername: mentor, studentUsername: student }))
      .rejects.toMatchObject({ code });
  });

  test("a 'mentor' that is really a student changes nothing even with takeOver", async () => {
    await seed([["sam", "student"], ["dan", "mentor", "alice"], ["alice", "student", "dan"]]);

    await expect(assignMentor({ mentorUsername: "sam", studentUsername: "alice", takeOver: true }))
      .rejects.toMatchObject({ code: "NOT_MENTOR" });
    expect(await linkOf("alice")).toBe("dan");
  });
});

describe("linkMentorToStudent (used by PUT /user/updateMentorship)", () => {
  test("two mentors racing for one student: exactly one wins", async () => {
    await seed([["bob", "mentor"], ["dan", "mentor"], ["alice", "student"]]);

    const results = await Promise.all([
      linkMentorToStudent({ mentorUsername: "bob", previousStudent: "", studentUsername: "alice" }),
      linkMentorToStudent({ mentorUsername: "dan", previousStudent: "", studentUsername: "alice" }),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    const winner = await linkOf("alice");
    expect(await linkOf(winner)).toBe("alice");
  });
});

describe("unassign", () => {
  test("ends a match from the mentor's side, on both accounts", async () => {
    await seed([["bob", "mentor", "alice"], ["alice", "student", "bob"]]);

    expect(await unassign("bob")).toBe("alice");
    expect(await linkOf("bob")).toBe("");
    expect(await linkOf("alice")).toBe("");
  });

  test("ends a match from the student's side", async () => {
    await seed([["bob", "mentor", "alice"], ["alice", "student", "bob"]]);

    expect(await unassign("alice")).toBe("bob");
    expect(await linkOf("bob")).toBe("");
  });

  test("fixing a one-sided link leaves the other person's real match alone", async () => {
    await seed([["sam", "student", "bob"], ["bob", "mentor", "alice"], ["alice", "student", "bob"]]);

    await unassign("sam");

    expect(await linkOf("sam")).toBe("");
    expect(await linkOf("bob")).toBe("alice");
  });

  test("refuses an unknown username", async () => {
    await expect(unassign("ghost")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("listMentorships", () => {
  test("groups pairs, unmatched users, and broken one-sided links", async () => {
    await seed([
      ["bob", "mentor", "alice"], ["alice", "student", "bob"],
      ["dan", "mentor"], ["cara", "student"],
      ["sam", "student", "bob"],
      ["pat", "parent", ""],
    ]);

    const result = await listMentorships();

    expect(result.pairs).toEqual([{ mentor: "bob", student: "alice" }]);
    expect(result.unmatchedMentors).toEqual(["dan"]);
    expect(result.unmatchedStudents).toEqual(["cara"]);
    expect(result.brokenLinks).toEqual([{ username: "sam", role: "student", pointsTo: "bob" }]);
  });
});

describe("manageMentorships script", () => {
  test.each([
    [["list"], { command: "list" }],
    [["assign", "bob", "alice"], { command: "assign", mentor: "bob", student: "alice", force: false }],
    [["assign", "bob", "alice", "--force"], { command: "assign", mentor: "bob", student: "alice", force: true }],
    [["unassign", "bob"], { command: "unassign", username: "bob" }],
  ])("parses %j", (argv, expected) => {
    expect(parseArgs(argv)).toEqual(expected);
  });

  test.each([[[]], [["assign", "bob"]], [["unassign"]], [["delete", "bob"]], [["list", "--yes"]], [["unassign", "bob", "--force"]]])(
    "rejects bad arguments %j with usage and exit code 2",
    async (argv) => {
      const logError = jest.fn();

      expect(await runCommand(argv, { log: jest.fn(), logError })).toBe(2);
      expect(logError.mock.calls[0][0]).toMatch(/Usage:/);
    }
  );

  test("assign reports the match and any released partners", async () => {
    await seed([["bob", "mentor", "alice"], ["alice", "student", "bob"], ["dan", "mentor", "cara"], ["cara", "student", "dan"]]);
    const log = jest.fn();

    const code = await runCommand(["assign", "bob", "cara", "--force"], { log, logError: jest.fn() });

    expect(code).toBe(0);
    const output = log.mock.calls.map((c) => c[0]).join("\n");
    expect(output).toMatch(/Matched mentor "bob" with student "cara"/);
    expect(output).toMatch(/previous student "alice"/);
    expect(output).toMatch(/previous mentor "dan"/);
  });

  test("a refused assignment exits 1 with a readable message and hints at --force", async () => {
    await seed([["bob", "mentor"], ["dan", "mentor", "alice"], ["alice", "student", "dan"]]);
    const logError = jest.fn();

    const code = await runCommand(["assign", "bob", "alice"], { log: jest.fn(), logError });

    expect(code).toBe(1);
    expect(logError).toHaveBeenCalledWith(expect.stringMatching(/already has a mentor \("dan"\).*--force/));
  });

  test("list prints pairs and flags broken links", async () => {
    await seed([["bob", "mentor", "alice"], ["alice", "student", "bob"], ["sam", "student", "bob"]]);
    const log = jest.fn();

    await runCommand(["list"], { log, logError: jest.fn() });

    const output = log.mock.calls[0][0];
    expect(output).toMatch(/bob {2}-> {2}alice/);
    expect(output).toMatch(/sam \(student\) points to "bob"/);
  });
});

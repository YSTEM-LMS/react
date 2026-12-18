/**
 * Mentor <-> student assignment.
 *
 * A mentorship is a one-to-one link stored on both accounts: the mentor's
 * `mentorshipUsername` is their student, and the student's is their mentor.
 * Live sessions (routes/meetings.js) and saved-game sharing
 * (services/savedGames.js) only trust the link when both sides agree, so every
 * write here keeps the two sides in step.
 *
 * Used by PUT /user/updateMentorship (a mentor choosing a student at sign-up)
 * and by scripts/manageMentorships.js (a coordinator fixing or changing
 * matches).
 */

const Users = require("../models/users");

const UNASSIGNED = ["", null];

class MentorshipError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "MentorshipError";
    this.code = code;
  }
}

/**
 * Links `mentorUsername` to `studentUsername` on both accounts.
 *
 * Without `takeOver`, the student is claimed atomically and only if they have
 * no mentor (or already have this one), so two mentors racing for the same
 * student can't both win. Returns null when the student doesn't exist, isn't a
 * student, or belongs to another mentor.
 *
 * With `takeOver` (coordinator use only), the student is moved even if they
 * already have a mentor, and that mentor's link is cleared.
 *
 * Either way, a mentor has one student at a time: `previousStudent` (the
 * mentor's current link) is released if it's someone else.
 *
 * Returns { student, previousMentor } on success. `previousMentor` is the
 * mentor the student was taken from, or "" if there wasn't one.
 */
async function linkMentorToStudent({ mentorUsername, previousStudent, studentUsername, takeOver = false }) {
  let student;
  let previousMentor = "";

  if (takeOver) {
    // Read the pre-update document so we know whose link to clear.
    const before = await Users.findOneAndUpdate(
      { username: studentUsername, role: "student" },
      { $set: { mentorshipUsername: mentorUsername } },
      { new: false }
    );
    if (!before) return null;
    student = { ...(before.toObject ? before.toObject() : before), mentorshipUsername: mentorUsername };
    const oldMentor = before.mentorshipUsername;
    if (oldMentor && oldMentor !== mentorUsername) {
      previousMentor = oldMentor;
      await Users.updateOne(
        { username: oldMentor, mentorshipUsername: studentUsername },
        { $set: { mentorshipUsername: "" } }
      );
    }
  } else {
    student = await Users.findOneAndUpdate(
      {
        username: studentUsername,
        role: "student",
        mentorshipUsername: { $in: [...UNASSIGNED, mentorUsername] },
      },
      { $set: { mentorshipUsername: mentorUsername } },
      { new: true }
    );
    if (!student) return null;
  }

  if (previousStudent && previousStudent !== studentUsername) {
    await Users.updateOne(
      { username: previousStudent, mentorshipUsername: mentorUsername },
      { $set: { mentorshipUsername: "" } }
    );
  }

  await Users.updateOne(
    { username: mentorUsername },
    { $set: { mentorshipUsername: studentUsername } }
  );

  return { student, previousMentor };
}

/**
 * Coordinator assignment: looks the mentor up, validates both sides, and
 * links them. Returns { student, previousMentor, previousStudent }. Throws
 * MentorshipError with a readable message on any problem.
 */
async function assignMentor({ mentorUsername, studentUsername, takeOver = false }) {
  if (!mentorUsername || !studentUsername) {
    throw new MentorshipError("MISSING", "Both a mentor and a student username are required.");
  }
  if (mentorUsername === studentUsername) {
    throw new MentorshipError("SELF", "A user can't be their own mentor.");
  }

  const mentor = await Users.findOne({ username: mentorUsername });
  if (!mentor) {
    throw new MentorshipError("NOT_FOUND", `No account named "${mentorUsername}".`);
  }
  if (mentor.role !== "mentor") {
    throw new MentorshipError("NOT_MENTOR", `"${mentorUsername}" is a ${mentor.role}, not a mentor.`);
  }

  const currentStudent = mentor.mentorshipUsername || "";
  const result = await linkMentorToStudent({
    mentorUsername,
    previousStudent: currentStudent,
    studentUsername,
    takeOver,
  });
  if (result) {
    // previousStudent: who this mentor was released from ("" if nobody).
    const previousStudent = currentStudent === studentUsername ? "" : currentStudent;
    return { ...result, previousStudent };
  }

  // Work out why, for a useful message.
  const target = await Users.findOne({ username: studentUsername });
  if (!target) {
    throw new MentorshipError("NOT_FOUND", `No account named "${studentUsername}".`);
  }
  if (target.role !== "student") {
    throw new MentorshipError("NOT_STUDENT", `"${studentUsername}" is a ${target.role}, not a student.`);
  }
  throw new MentorshipError(
    "STUDENT_TAKEN",
    `"${studentUsername}" already has a mentor ("${target.mentorshipUsername}"). Re-run with --force to move them.`
  );
}

/**
 * Clears a user's mentorship and the partner's link back to them.
 * Returns the former partner's username, or "" if there was none.
 */
async function unassign(username) {
  const user = await Users.findOne({ username });
  if (!user) {
    throw new MentorshipError("NOT_FOUND", `No account named "${username}".`);
  }
  const partner = user.mentorshipUsername || "";
  if (partner) {
    await Users.updateOne(
      { username: partner, mentorshipUsername: username },
      { $set: { mentorshipUsername: "" } }
    );
  }
  await Users.updateOne({ username }, { $set: { mentorshipUsername: "" } });
  return partner;
}

/**
 * Snapshot of every mentor/student link, for the coordinator:
 *   pairs            both sides point at each other
 *   brokenLinks      one side points at someone who doesn't point back
 *   unmatchedMentors / unmatchedStudents
 */
async function listMentorships() {
  const accounts = await Users.find(
    { role: { $in: ["mentor", "student"] } },
    { username: 1, role: 1, mentorshipUsername: 1, _id: 0 }
  ).lean();

  const byUsername = new Map(accounts.map((a) => [a.username, a]));
  const pairs = [];
  const brokenLinks = [];
  const unmatchedMentors = [];
  const unmatchedStudents = [];

  for (const account of accounts) {
    const partnerName = account.mentorshipUsername;
    if (!partnerName) {
      (account.role === "mentor" ? unmatchedMentors : unmatchedStudents).push(account.username);
      continue;
    }
    const partner = byUsername.get(partnerName);
    const mutual = partner && partner.mentorshipUsername === account.username && partner.role !== account.role;
    if (!mutual) {
      brokenLinks.push({ username: account.username, role: account.role, pointsTo: partnerName });
    } else if (account.role === "mentor") {
      pairs.push({ mentor: account.username, student: partnerName });
    }
  }

  const byName = (a, b) => String(a).localeCompare(String(b));
  return {
    pairs: pairs.sort((a, b) => byName(a.mentor, b.mentor)),
    brokenLinks: brokenLinks.sort((a, b) => byName(a.username, b.username)),
    unmatchedMentors: unmatchedMentors.sort(byName),
    unmatchedStudents: unmatchedStudents.sort(byName),
  };
}

module.exports = {
  MentorshipError,
  linkMentorToStudent,
  assignMentor,
  unassign,
  listMentorships,
};

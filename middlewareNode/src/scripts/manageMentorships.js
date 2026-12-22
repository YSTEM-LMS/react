/**
 * Mentor Assignment Tool (coordinators / admins)
 *
 * Mentors can choose an unmatched student when they sign up. Everything else
 * (matching a mentor who skipped that step, moving a student to a different
 * mentor, ending a match, or checking who is matched with whom) goes through
 * this script until there's an admin screen for it.
 *
 * Usage (from middlewareNode/):
 *   npm run mentorships -- list
 *   npm run mentorships -- assign <mentorUsername> <studentUsername>
 *   npm run mentorships -- assign <mentorUsername> <studentUsername> --force
 *   npm run mentorships -- unassign <username>
 *
 *   list      Shows every pair, unmatched mentors and students, and any
 *             broken one-sided links (which block live sessions).
 *   assign    Links the mentor and student on both accounts. If the mentor
 *             already had a student, that student is released. Refuses if the
 *             student already has a different mentor, unless --force is given,
 *             in which case the old mentor is released.
 *   unassign  Ends a user's match (mentor or student) on both accounts.
 *
 * Requires MONGO_URI (or config/default.json) pointing at the target
 * database. It changes real accounts: double-check usernames with `list`
 * first.
 */

require("dotenv").config();
const {
  MentorshipError,
  assignMentor,
  unassign,
  listMentorships,
} = require("../services/mentorships");

const USAGE = [
  "Usage:",
  "  npm run mentorships -- list",
  "  npm run mentorships -- assign <mentorUsername> <studentUsername> [--force]",
  "  npm run mentorships -- unassign <username>",
].join("\n");

function parseArgs(argv) {
  const flags = argv.filter((a) => a.startsWith("--"));
  const positional = argv.filter((a) => !a.startsWith("--")).map((a) => a.trim());
  const unknownFlags = flags.filter((f) => f !== "--force");
  if (unknownFlags.length) {
    return { error: `Unknown option: ${unknownFlags.join(", ")}` };
  }
  const [command, ...rest] = positional;
  const force = flags.includes("--force");

  if (command === "list" && rest.length === 0 && !force) return { command };
  if (command === "assign" && rest.length === 2) {
    return { command, mentor: rest[0], student: rest[1], force };
  }
  if (command === "unassign" && rest.length === 1 && !force) {
    return { command, username: rest[0] };
  }
  return { error: command ? `Wrong arguments for "${command}".` : "No command given." };
}

function formatList({ pairs, brokenLinks, unmatchedMentors, unmatchedStudents }) {
  const lines = [`Matched pairs (${pairs.length}):`];
  pairs.forEach((p) => lines.push(`  ${p.mentor}  ->  ${p.student}`));
  lines.push("", `Mentors without a student (${unmatchedMentors.length}):`);
  unmatchedMentors.forEach((u) => lines.push(`  ${u}`));
  lines.push("", `Students without a mentor (${unmatchedStudents.length}):`);
  unmatchedStudents.forEach((u) => lines.push(`  ${u}`));
  if (brokenLinks.length) {
    lines.push("", `Broken one-sided links (${brokenLinks.length}) - these users can't start sessions:`);
    brokenLinks.forEach((b) => lines.push(`  ${b.username} (${b.role}) points to "${b.pointsTo}", who doesn't point back`));
    lines.push("  Fix with `unassign <username>` and then `assign` again.");
  }
  return lines.join("\n");
}

/**
 * Runs one command against an already-connected database. Returns the
 * process exit code; all output goes through `log` / `logError`.
 */
async function runCommand(argv, { log = console.log, logError = console.error } = {}) {
  const args = parseArgs(argv);
  if (args.error) {
    logError(`${args.error}\n\n${USAGE}`);
    return 2;
  }

  try {
    if (args.command === "list") {
      log(formatList(await listMentorships()));
    } else if (args.command === "assign") {
      const result = await assignMentor({
        mentorUsername: args.mentor,
        studentUsername: args.student,
        takeOver: args.force,
      });
      log(`Matched mentor "${args.mentor}" with student "${args.student}".`);
      if (result.previousStudent) log(`  Released "${args.mentor}"'s previous student "${result.previousStudent}".`);
      if (result.previousMentor) log(`  Released "${args.student}"'s previous mentor "${result.previousMentor}".`);
    } else {
      const partner = await unassign(args.username);
      log(partner
        ? `Ended the match between "${args.username}" and "${partner}".`
        : `"${args.username}" had no match. Nothing changed.`);
    }
    return 0;
  } catch (err) {
    if (err instanceof MentorshipError) {
      logError(`Error: ${err.message}`);
      return 1;
    }
    throw err;
  }
}

async function main() {
  const mongoose = require("mongoose");
  const config = require("config");
  await mongoose.connect(config.get("mongoURI"));
  try {
    process.exitCode = await runCommand(process.argv.slice(2));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Mentor assignment failed:", err.message);
    process.exit(1);
  });
}

module.exports = { parseArgs, formatList, runCommand };

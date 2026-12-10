import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import matter from "gray-matter";
import { openDatabase } from "../src/db/connection";
import { readPublicProblem } from "../src/db/content";
import { devProfile } from "../src/db/dev-profile";
import { migrate } from "../src/db/migrate";
import {
  findProblem, findPublicUserProfile, findSubmission, findUser, listProblems,
  listPublicSubmissions, listUserSubmissions, readPracticeStats, recordSubmission,
} from "../src/db/practice";
import { seed } from "../src/db/seed";
import { filterProblems } from "../src/lib/practice";

function practiceDatabase(t: TestContext) {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  migrate(db);
  assert.ok(seed(db) >= 2);
  const alex = findUser(db, "alex");
  assert.ok(alex);
  return { db, alex };
}

test("problem details preserve the Markdown body verbatim before and after seeding", (t) => {
  const { db } = practiceDatabase(t);
  const { content } = matter(readFileSync("content/problems/CL001/problem.md", "utf8"));

  assert.equal(readPublicProblem("CL001").statementMarkdown, content);
  assert.equal(findProblem(db, "CL001", null)?.statementMarkdown, content);
});

test("the four new Predict Output exercises seed and grade with the existing rules", (t) => {
  const { db, alex } = practiceDatabase(t);
  const exercises = [
    ["CL003", "Counting with a Loop", "Easy", "4 4\n3 3\n2 2\n1 1\n"],
    ["CL005", "Building a Message", "Medium", "Lab-8\nLab-10\nLab-12\n"],
    ["CL007", "Following Nested Loops", "Medium", "Row 1: 1 2 3\nRow 2: 1 2 3\nRow 3: 1 2 3\n"],
    ["CL009", "Tracing Recursive Calls", "Hard", "down 3\ndown 2\ndown 1\nbase\nup 3\nup 2\nup 1\n"],
  ] as const;

  for (const [slug, title, difficulty, wrong] of exercises) {
    const content = readPublicProblem(slug);
    assert.deepEqual([content.title, content.difficulty, content.type], [title, difficulty, "Predict Output"]);
    const seeded = findProblem(db, slug, alex.id);
    assert.ok(seeded && seeded.type === "Predict Output");
    assert.equal(seeded.exampleCode, content.exampleCode);
    assert.match(readFileSync(`content/problems/${slug}/editorial.md`, "utf8"), /## Explanation/);

    const { expectedOutput } = JSON.parse(readFileSync(`content/problems/${slug}/answer.json`, "utf8"));
    for (const [text, verdict] of [[expectedOutput, "AC"], [expectedOutput.replace(/\n/g, "\r\n"), "AC"], [wrong, "WA"]]) {
      const id = recordSubmission(db, alex.id, slug, { type: "Predict Output", text });
      assert.ok(id);
      assert.equal(findSubmission(db, id)?.verdict, verdict);
    }
  }
});

test("the role migration upgrades an existing user without changing their submissions", (t) => {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync("src/db/migrations/001_practice.sql", "utf8"));
  db.exec(`
    CREATE TABLE schema_migrations (name TEXT PRIMARY KEY) STRICT;
    INSERT INTO schema_migrations (name) VALUES ('001_practice.sql');
    INSERT INTO users (id, username, display_name, time_zone, created_at)
    VALUES (7, 'legacy', 'Legacy User', 'UTC', 100);
    INSERT INTO problems (id, slug, title, question_type, difficulty, statement_markdown, example_code, code_language)
    VALUES (9, 'legacy-problem', 'Legacy Problem', 'Predict Output', 'Easy', 'Predict the output.', '', 'c');
    INSERT INTO submissions (id, user_id, problem_id, verdict, submitted_at, submitted_text)
    VALUES ('legacy-attempt', 7, 9, 'AC', 200, '19');
  `);
  const originalSubmission = db.prepare("SELECT * FROM submissions WHERE id = 'legacy-attempt'").get();
  assert.ok(originalSubmission);

  migrate(db);
  migrate(db);

  assert.deepEqual(findUser(db, "legacy"), {
    id: 7, username: "legacy", displayName: "Legacy User", timeZone: "UTC", role: "user",
  });
  assert.equal(db.prepare("SELECT created_at FROM users WHERE id = 7").get()?.created_at, 100);
  assert.deepEqual(db.prepare("SELECT * FROM submissions WHERE id = 'legacy-attempt'").get(), originalSubmission);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("user lookups return both roles and reseeding preserves them", (t) => {
  const { db, alex } = practiceDatabase(t);
  const insertWithRole = db.prepare(`
    INSERT INTO users (username, display_name, time_zone, created_at, role) VALUES (?, ?, 'UTC', 0, ?)
  `);
  insertWithRole.run("test-admin", "Test Admin", "admin");
  db.prepare(`
    INSERT INTO users (username, display_name, time_zone, created_at) VALUES ('test-user', 'Test User', 'UTC', 0)
  `).run();

  assert.equal(devProfile.role, "user");
  assert.equal(alex.role, "user");
  const admin = findUser(db, "test-admin");
  const user = findUser(db, "test-user");
  assert.equal(admin?.role, "admin");
  assert.equal(user?.role, "user");
  assert.equal(findUser(db, "missing"), null);
  assert.throws(() => insertWithRole.run("invalid", "Invalid Role", "moderator"), /CHECK constraint failed/);
  assert.throws(() => insertWithRole.run("null-role", "Missing Role", null), /NOT NULL constraint failed/);

  assert.equal(seed(db), 0);
  assert.deepEqual(findUser(db, "alex"), alex);
  assert.deepEqual(findUser(db, "test-admin"), admin);
  assert.deepEqual(findUser(db, "test-user"), user);
});

test("public profiles expose only public fields and count each solved problem once per user", (t) => {
  const { db, alex } = practiceDatabase(t);
  const joinedAt = "2026-11-01T00:00:00.000Z";
  db.prepare(`
    INSERT INTO users (id, username, display_name, time_zone, created_at, role, email, password_hash)
    VALUES (2, 'sam', 'Sam', 'UTC', ?, 'admin', 'private@example.test', 'test-password-hash')
  `).run(Date.parse(joinedAt));

  function samSummary() {
    const profile = findPublicUserProfile(db, "sam");
    assert.ok(profile);
    const { activity, ...summary } = profile;
    assert.equal(activity.days.length, 365);
    assert.doesNotMatch(JSON.stringify(profile), /private@example\.test|test-password-hash|passwordHash|password_hash|email/);
    return summary;
  }
  const sam = { username: "sam", displayName: "Sam", joinedAt };
  const initialSam = findPublicUserProfile(db, "sam");
  assert.ok(initialSam);
  assert.equal(initialSam.activity.currentStreak, 0);
  assert.equal(initialSam.activity.longestStreak, 0);
  assert.ok(initialSam.activity.days.every(({ solved, difficulty }) => solved === 0 && difficulty === null));
  assert.deepEqual(samSummary(), { ...sam, solvedProblems: 0, totalAttempts: 0 });
  assert.equal(findPublicUserProfile(db, "unknown"), null);

  recordSubmission(db, alex.id, "CL001", { type: "Predict Output", text: "19" });
  recordSubmission(db, alex.id, "CL001", { type: "Predict Output", text: "19" });
  recordSubmission(db, alex.id, "CL002", { type: "Find the Error", optionKey: "a" });
  recordSubmission(db, 2, "CL002", { type: "Find the Error", optionKey: "b" });

  // Catch reads of private columns even when the mapper drops them from the response.
  db.function("private_profile_field", (name) => assert.fail(`Public profile query read users.${name}`));
  db.exec(`
    CREATE TEMP VIEW users AS SELECT id, username, display_name, time_zone, created_at,
      private_profile_field('email') AS email,
      private_profile_field('password_hash') AS password_hash,
      private_profile_field('role') AS role
    FROM main.users
  `);

  const alexProfile = findPublicUserProfile(db, "alex");
  assert.equal(alexProfile?.solvedProblems, 1);
  assert.equal(alexProfile?.totalAttempts, 3);
  assert.deepEqual(samSummary(), { ...sam, solvedProblems: 1, totalAttempts: 1 });
});

test("profile activity uses the owner's dates across DST and full-history accepted streaks", (t) => {
  const { db, alex } = practiceDatabase(t);
  db.prepare("UPDATE users SET time_zone = 'America/New_York' WHERE id = ?").run(alex.id);
  const insert = db.prepare(`
    INSERT INTO submissions (id, user_id, problem_id, verdict, submitted_at, submitted_text)
    SELECT lower(hex(randomblob(16))), ?, id, ?, ?, 'sample' FROM problems WHERE slug = ?
  `);
  function submit(time: string, slug = "CL001", verdict = "AC") {
    insert.run(alex.id, verdict, Date.parse(time), slug);
  }
  // This four-day run is older than the visible window.
  for (const day of ["01", "02", "03", "04"]) submit(`2022-01-${day}T12:00Z`);
  submit("2024-03-10T04:59Z"); // Mar 9 in New York
  submit("2024-03-10T05:00Z"); // Mar 10 at midnight
  submit("2024-03-10T07:01Z"); // same problem after DST jumps forward
  submit("2024-03-11T03:59Z", "CL009"); // still Mar 10
  submit("2024-03-11T04:00Z", "CL005", "WA");

  function activity(time: string) {
    return findPublicUserProfile(db, "alex", Date.parse(time))!.activity;
  }
  const { days, currentStreak, longestStreak } = activity("2024-03-11T12:00Z");
  assert.equal(days.length, 365);
  assert.equal(days[0].date, "2023-03-13");
  assert.ok(days.some(({ date }) => date === "2024-02-29"));
  assert.deepEqual(days.slice(-3), [
    { date: "2024-03-09", solved: 1, difficulty: "Easy" },
    { date: "2024-03-10", solved: 2, difficulty: "Hard" },
    { date: "2024-03-11", solved: 0, difficulty: null },
  ]);
  assert.equal(currentStreak, 2);
  assert.equal(longestStreak, 4);
  assert.equal(activity("2024-03-10T12:00Z").currentStreak, 2);
  assert.equal(activity("2024-03-12T12:00Z").currentStreak, 0);
  submit("2024-11-03T05:30Z");
  submit("2024-11-03T06:30Z");
  assert.equal(activity("2024-11-03T12:00Z").days.at(-1)?.solved, 1);

  // Consecutive days across leap day and highest-difficulty order independence (Hard before Easy, Easy + Medium).
  submit("2024-02-28T17:00Z", "CL009");
  submit("2024-02-28T18:00Z", "CL001");
  submit("2024-02-29T17:00Z", "CL001");
  submit("2024-02-29T18:00Z", "CL005");
  submit("2024-03-01T17:00Z", "CL001");
  const leap = activity("2024-03-01T20:00Z");
  assert.deepEqual(leap.days.slice(-3), [
    { date: "2024-02-28", solved: 2, difficulty: "Hard" },
    { date: "2024-02-29", solved: 2, difficulty: "Medium" },
    { date: "2024-03-01", solved: 1, difficulty: "Easy" },
  ]);
  assert.equal(leap.currentStreak, 3);
  assert.equal(leap.longestStreak, 4);
});

test("migrations and reseeding preserve problem IDs, users, and submission history", (t) => {
  const { db, alex } = practiceDatabase(t);
  const readProblems = () => db.prepare("SELECT id, slug FROM problems ORDER BY slug").all();
  const problems = readProblems();
  assert.deepEqual(problems.slice(0, 2).map(({ slug }) => slug), ["CL001", "CL002"]);
  const id = recordSubmission(db, alex.id, "CL001", { type: "Predict Output", text: "19" });
  assert.ok(id);

  migrate(db);
  assert.equal(seed(db), 0);
  assert.deepEqual(readProblems(), problems);
  assert.deepEqual(findUser(db, "alex"), alex);
  assert.equal(findSubmission(db, id)?.verdict, "AC");
});

function databaseBeforeComplexityMigration(t: TestContext) {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  db.exec("CREATE TABLE schema_migrations (name TEXT PRIMARY KEY) STRICT");
  for (const file of ["001_practice.sql", "002_user_roles.sql", "003_account_credentials.sql"]) {
    db.exec(readFileSync(`src/db/migrations/${file}`, "utf8"));
    db.prepare("INSERT INTO schema_migrations VALUES (?)").run(file);
  }
  db.exec(`
    INSERT INTO users (id, username, display_name, time_zone, role, created_at)
      VALUES (7, 'legacy', 'Legacy Admin', 'UTC', 'admin', 100);
    INSERT INTO problems VALUES (15, 'old', 'Old question', 'Find the Error', 'Easy', 'Fix it.', 'i++;', 'c');
    INSERT INTO tags VALUES (3, 'Loops');
    INSERT INTO problem_tags VALUES (15, 3);
    INSERT INTO problem_options VALUES (15, 'keep', 'i++', 1), (15, 'change', 'i--', 2);
    INSERT INTO problem_answers VALUES (15, NULL, 'change');
    INSERT INTO submissions VALUES
      ('first', 7, 15, 'WA', 110, NULL, 'keep'), ('second', 7, 15, 'AC', 120, NULL, 'change');
  `);
  return db;
}

test("the complexity migration preserves existing problem content, option keys and attempts", (t) => {
  const db = databaseBeforeComplexityMigration(t);
  const tables = ["users", "problems", "tags", "problem_tags", "problem_options", "problem_answers", "submissions"];
  const snapshot = () => tables.map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all());
  const before = snapshot();

  migrate(db);
  migrate(db);
  assert.deepEqual(snapshot(), before);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  assert.equal(db.prepare("PRAGMA foreign_keys").get()?.foreign_keys, 1);
  assert.throws(() => db.exec("UPDATE problems SET question_type = 'Unknown' WHERE id = 15"), /CHECK/);
  seed(db);
  assert.equal(findProblem(db, "CL013", 7)?.type, "Complexity Analysis");
  assert.equal(seed(db), 0);
});

test("a failed complexity migration rolls back the schema and restores foreign key enforcement", (t) => {
  const db = databaseBeforeComplexityMigration(t);
  db.exec(`
    PRAGMA foreign_keys = OFF;
    INSERT INTO problem_tags VALUES (15, 999);
    PRAGMA foreign_keys = ON;
  `);
  const schema = () => db.prepare("SELECT name, sql FROM sqlite_schema ORDER BY name").all();
  const before = schema();
  assert.throws(() => migrate(db), /foreign key/i);
  assert.deepEqual(schema(), before);
  assert.equal(db.prepare("SELECT 1 FROM schema_migrations WHERE name = '004_complexity_analysis.sql'").get(), undefined);
  assert.equal(db.prepare("SELECT tag_id FROM problem_tags WHERE tag_id = 999").get()?.tag_id, 999);
  assert.equal(findSubmission(db, "second")?.verdict, "AC");
  assert.equal(db.prepare("PRAGMA foreign_keys").get()?.foreign_keys, 1);
});

test("Predict Output and Find the Error preserve inputs and track problem status per user", (t) => {
  const { db, alex } = practiceDatabase(t);
  const statuses = (userId: number | null) => listProblems(db, userId)
    .filter(({ slug }) => slug === "CL001" || slug === "CL002")
    .map(({ status }) => status);
  const initialStatuses = statuses(alex.id);
  assert.deepEqual(initialStatuses, ["Not attempted", "Not attempted"]);

  const rawText = "19 \t\r\n \t\r\n";
  const correct = recordSubmission(db, alex.id, "CL001", { type: "Predict Output", text: rawText });
  assert.ok(correct);
  assert.match(correct, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(findSubmission(db, correct)?.submittedAnswer, rawText);
  assert.equal(findSubmission(db, correct)?.verdict, "AC");

  const wrongText = recordSubmission(db, alex.id, "CL001", { type: "Predict Output", text: " 19" });
  const wrongChoice = recordSubmission(db, alex.id, "CL002", { type: "Find the Error", optionKey: "a" });
  assert.ok(wrongText && wrongChoice);
  assert.equal(findSubmission(db, wrongText)?.verdict, "WA");
  assert.equal(findSubmission(db, wrongChoice)?.verdict, "WA");
  assert.deepEqual(statuses(alex.id), ["Solved", "Attempted"]);

  const correctChoice = recordSubmission(db, alex.id, "CL002", { type: "Find the Error", optionKey: "b" });
  assert.ok(correctChoice);
  assert.equal(findSubmission(db, correctChoice)?.verdict, "AC");
  assert.equal(findSubmission(db, correctChoice)?.submittedAnswer, "count - 1");
  assert.deepEqual(statuses(alex.id), ["Solved", "Solved"]);

  assert.equal(recordSubmission(db, alex.id, "CL002", { type: "Find the Error", optionKey: "unknown" }), null);
  assert.equal(recordSubmission(db, alex.id, "CL002", { type: "Predict Output", text: "b" }), null);
  assert.equal(recordSubmission(db, alex.id, "missing", { type: "Predict Output", text: "19" }), null);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM submissions").get()?.count, 4);

  db.prepare("INSERT INTO users (id, username, display_name, time_zone, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(2, "sam", "Sam", "UTC", 0);
  assert.deepEqual(statuses(2), initialStatuses);
  assert.deepEqual(statuses(null), [null, null]);

  const problem = findProblem(db, "CL002", alex.id);
  assert.equal(problem?.type, "Find the Error");
  assert.deepEqual(problem.options.map(({ key }) => key), ["a", "b", "c", "d"]);
  assert.doesNotMatch(JSON.stringify(problem), /correctOptionKey|correct_option_key|expectedOutput|expected_output/);
});

function assertSeededDetail(db: ReturnType<typeof openDatabase>, content: ReturnType<typeof readPublicProblem>) {
  const detail = findProblem(db, content.slug, null);
  assert.ok(detail);
  // SQLite returns tags in creation order, which may differ from the Markdown order.
  assert.deepEqual({ ...detail, tags: new Set(detail.tags) }, { ...content, tags: new Set(content.tags) });
}

const findTheErrorExercises = [
  {
    slug: "CL004", title: "A Condition That Never Matches", difficulty: "Easy", tags: ["Conditionals", "Variables"],
    correctKey: "a", correction: "temperature < 2 || temperature > 8",
  },
  {
    slug: "CL006", title: "Where Did the Variable Go?", difficulty: "Medium", tags: ["Variables", "Scope", "Functions"],
    correctKey: "d", correction: "balance += amount;",
  },
  {
    slug: "CL008", title: "Numbers Hidden in Strings", difficulty: "Medium", tags: ["Strings", "Type Conversion"],
    correctKey: "b", correction: "digit - '0'",
  },
  {
    slug: "CL010", title: "The Missing Base Case", difficulty: "Hard", tags: ["Recursion", "Conditionals"],
    correctKey: "c", correction: "n < 10",
  },
];

for (const { slug, title, difficulty, tags, correctKey, correction } of findTheErrorExercises) {
  test(`${slug} seeds its catalogue entry and grades each Find the Error choice`, (t) => {
    const { db, alex } = practiceDatabase(t);
    const type = "Find the Error";
    const content = readPublicProblem(slug);
    assert.equal(content.type, type);
    assert.equal(content.codeLanguage, "c");
    assert.deepEqual(content.options.map(({ key }) => key), ["a", "b", "c", "d"]);
    assert.equal(content.options.find(({ key }) => key === correctKey)?.label, correction);
    assert.ok(readFileSync(`content/problems/${slug}/editorial.md`, "utf8").trim());

    assert.equal(seed(db), 0);
    const summary = listProblems(db, null).find((entry) => entry.slug === slug);
    assert.ok(summary);
    assert.deepEqual({ ...summary, tags: new Set(summary.tags) }, {
      slug, title, type, difficulty, tags: new Set(tags), status: null,
    });
    assertSeededDetail(db, content);

    for (const { key, label } of content.options) {
      const id = recordSubmission(db, alex.id, slug, { type, optionKey: key });
      assert.ok(id);
      const submission = findSubmission(db, id);
      assert.equal(submission?.verdict, key === correctKey ? "AC" : "WA");
      assert.equal(submission?.submittedAnswer, label);
    }
    assert.equal(recordSubmission(db, alex.id, slug, { type, optionKey: "unknown" }), null);
    assert.equal(recordSubmission(db, alex.id, slug, { type: "Trace Variables", optionKey: correctKey }), null);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM submissions").get()?.count, 4);
  });
}

test("submission lists return the newest 50 attempts in scope with stable ordering for ties", (t) => {
  const { db, alex } = practiceDatabase(t);
  db.exec(`
    INSERT INTO users (id, username, display_name, time_zone, created_at) VALUES (2, 'sam', 'Sam', 'UTC', 0)
  `);
  const insert = db.prepare(`
    INSERT INTO submissions (id, user_id, problem_id, verdict, submitted_at, submitted_text)
    SELECT ?, ?, id, 'AC', ?, '19' FROM problems WHERE slug = 'CL001'
  `);
  const times = Array.from({ length: 52 }, (_, index) => index);
  for (const time of times) {
    insert.run(`alex-${time}`, alex.id, time);
    insert.run(`sam-${time}`, 2, time);
  }

  const newestFirst = times.reverse();
  assert.deepEqual(
    listPublicSubmissions(db).map(({ id }) => id),
    newestFirst.slice(0, 25).flatMap((time) => [`sam-${time}`, `alex-${time}`]),
  );
  assert.deepEqual(
    listUserSubmissions(db, alex.id).map(({ id }) => id),
    newestFirst.slice(0, 50).map((time) => `alex-${time}`),
  );
});

test("public submission summaries and detail return only public fields, including for another submitter", (t) => {
  const { db, alex } = practiceDatabase(t);
  assert.deepEqual(listPublicSubmissions(db), []);
  assert.equal(findSubmission(db, "missing"), null);
  db.exec(`
    INSERT INTO users (id, username, display_name, time_zone, created_at, role, email, password_hash)
    VALUES (2, 'sam', 'Sam', 'Europe/Paris', 0, 'admin', 'sam@example.test', 'test-password-hash')
  `);
  const submittedAt = "2026-11-01T01:23:45.000Z";
  const id = recordSubmission(db, 2, "CL002", { type: "Find the Error", optionKey: "a" }, Date.parse(submittedAt));
  assert.ok(id);
  // Catch reads of private columns even when the mapper drops them from the response.
  db.function("private_account_field", (name) => assert.fail(`Public submission query read users.${name}`));
  db.exec(`
    CREATE TEMP VIEW users AS SELECT id, username,
      private_account_field('email') AS email,
      private_account_field('password_hash') AS password_hash,
      private_account_field('role') AS role
    FROM main.users
  `);
  const problem = { slug: "CL002", title: "Last Item in an Array" };
  const summary = { id, username: "sam", problem, submittedAt, verdict: "WA" };
  assert.deepEqual(listPublicSubmissions(db), [summary]);
  assert.deepEqual(listUserSubmissions(db, 2), [summary]);
  assert.deepEqual(listUserSubmissions(db, alex.id), []);
  assert.deepEqual(findSubmission(db, id), {
    ...summary,
    problem: { ...problem, type: "Find the Error" },
    submittedAnswer: "count + 1",
  });
});

test("complexity questions expose ordered choices and grade the submitted stable key", (t) => {
  const { db, alex } = practiceDatabase(t);
  const slug = "CL013";
  const type = "Complexity Analysis";
  const catalogue = listProblems(db, null);
  const matches = filterProblems(catalogue, { type, query: "", difficulty: "", tag: "" });
  assert.ok(matches.some((problem) => problem.slug === slug));
  assert.ok(matches.every((problem) => problem.type === type));

  const content = readPublicProblem(slug);
  assert.equal(content.type, type);
  assert.equal(content.codeLanguage, "c");
  assert.ok(content.statementMarkdown && content.exampleCode);
  assert.deepEqual(content.options.map((option) => option.key), ["a", "b", "c", "d"]);
  const detail = findProblem(db, slug, null);
  assert.deepEqual(detail, content);
  assert.doesNotMatch(JSON.stringify([catalogue, content, detail]), /correctOptionKey|correct_option_key|expectedOutput|expected_output/);

  const wrong = recordSubmission(db, alex.id, slug, { type, optionKey: "a" });
  assert.ok(wrong);
  assert.equal(findProblem(db, slug, alex.id)?.status, "Attempted");
  const correct = recordSubmission(db, alex.id, slug, { type, optionKey: "b" });
  assert.ok(correct);
  assert.equal(findProblem(db, slug, alex.id)?.status, "Solved");
  const selectedKey = db.prepare("SELECT selected_option_key FROM submissions WHERE id = ?");
  for (const [id, key, label, verdict] of [[wrong, "a", "O(1)", "WA"], [correct, "b", "O(log n)", "AC"]]) {
    const submission = findSubmission(db, id);
    assert.equal(submission?.submittedAnswer, label);
    assert.equal(submission?.verdict, verdict);
    assert.equal(selectedKey.get(id)?.selected_option_key, key);
  }

  for (const optionKey of ["", "unknown", "O(log n)"]) {
    assert.equal(recordSubmission(db, alex.id, slug, { type, optionKey }), null);
  }
  assert.equal(recordSubmission(db, alex.id, "unknown", { type, optionKey: "b" }), null);
  assert.equal(recordSubmission(db, alex.id, "CL002", { type, optionKey: "b" }), null);
  assert.equal(recordSubmission(db, alex.id, slug, { type: "Find the Error", optionKey: "b" }), null);
  assert.equal(recordSubmission(db, alex.id, slug, { type: "Predict Output", text: "b" }), null);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM submissions").get()?.count, 2);
});

test("Trace Variables keeps its key private and grades only a valid choice for the right problem type", (t) => {
  const { db, alex } = practiceDatabase(t);
  const slug = "CL014";
  const type = "Trace Variables";
  const matches = filterProblems(listProblems(db, null), { type, query: "", tag: "", difficulty: "" });
  assert.ok(matches.some((p) => p.slug === slug));
  const detail = readPublicProblem(slug);
  assert.equal(detail.type, type);
  assert.deepEqual(detail.options.map((option) => option.key), ["a", "b", "c", "d"]);
  assertSeededDetail(db, detail);
  assert.doesNotMatch(JSON.stringify(detail), /correctOptionKey|correct_option_key/);

  for (const [optionKey, verdict, label] of [["a", "WA", "2"], ["c", "AC", "5"]]) {
    const id = recordSubmission(db, alex.id, slug, { type, optionKey });
    assert.ok(id);
    assert.equal(findSubmission(db, id)?.verdict, verdict);
    assert.equal(findSubmission(db, id)?.submittedAnswer, label);
  }
  assert.equal(recordSubmission(db, alex.id, slug, { type, optionKey: "5" }), null);
  assert.equal(recordSubmission(db, alex.id, "unknown", { type, optionKey: "c" }), null);
  assert.equal(recordSubmission(db, alex.id, slug, { type: "Find the Error", optionKey: "c" }), null);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM submissions").get()?.count, 2);
  assert.equal(seed(db), 0);
  assert.equal(findProblem(db, slug, alex.id)?.status, "Solved");
});

test("SQLite rejects modifications, replacement, invalid verdicts, and cross-problem choices", (t) => {
  const { db, alex } = practiceDatabase(t);
  const id = recordSubmission(db, alex.id, "CL001", { type: "Predict Output", text: "19" });
  assert.ok(id);
  const problemId = Number(db.prepare("SELECT id FROM problems WHERE slug = 'CL001'").get()?.id);

  assert.throws(() => db.prepare("UPDATE submissions SET verdict = 'WA' WHERE id = ?").run(id), /immutable/);
  assert.throws(() => db.prepare("DELETE FROM submissions WHERE id = ?").run(id), /immutable/);
  assert.throws(() => db.prepare("DELETE FROM users WHERE id = ?").run(alex.id), /FOREIGN KEY/);
  assert.throws(() => db.prepare("DELETE FROM problems WHERE id = ?").run(problemId), /FOREIGN KEY/);
  assert.throws(() => db.prepare("INSERT OR REPLACE INTO submissions SELECT * FROM submissions WHERE id = ?").run(id), /immutable/);
  assert.throws(() => db.prepare(
    "INSERT INTO submissions VALUES ('cross-problem', ?, ?, 'WA', 0, NULL, 'b')",
  ).run(alex.id, problemId), /FOREIGN KEY/);
  assert.throws(() => db.prepare(
    "UPDATE problem_answers SET expected_output = NULL, correct_option_key = 'b' WHERE problem_id = ?",
  ).run(problemId), /FOREIGN KEY/);
  assert.throws(() => db.prepare(
    "INSERT INTO submissions VALUES ('unknown-verdict', ?, ?, 'unknown', 0, '19', NULL)",
  ).run(alex.id, problemId), /FOREIGN KEY/);
  assert.equal(findSubmission(db, id)?.verdict, "AC");
});

test("stats use local first solves, accepted streak days, and all graded attempts per tag", (t) => {
  const { db, alex } = practiceDatabase(t);
  const now = Date.parse("2026-12-02T16:30:00Z");
  const empty = readPracticeStats(db, alex, now);
  assert.equal(empty.today, "2026-12-03");
  assert.equal(empty.streak, 0);
  assert.ok(empty.topics.every(({ accuracy }) => accuracy === null));
  assert.deepEqual(empty.days.slice(0, 4).map(({ solved }) => solved), [0, 0, 0, null]);

  // Shanghai midnight separates the first two acceptances into different months.
  recordSubmission(db, alex.id, "CL001", { type: "Predict Output", text: "19" }, Date.parse("2026-11-30T15:59:00Z"));
  recordSubmission(db, alex.id, "CL002", { type: "Find the Error", optionKey: "b" }, Date.parse("2026-11-30T16:01:00Z"));
  recordSubmission(db, alex.id, "CL001", { type: "Predict Output", text: "19" }, Date.parse("2026-12-01T16:01:00Z"));
  recordSubmission(db, alex.id, "CL001", { type: "Predict Output", text: "20" }, Date.parse("2026-12-02T16:01:00Z"));

  const stats = readPracticeStats(db, alex, now);
  assert.equal(stats.streak, 3);
  assert.deepEqual(stats.days.slice(0, 4).map(({ solved }) => solved), [1, 0, 0, null]);
  for (const tag of ["Arithmetic", "Input/Output"]) {
    assert.deepEqual(stats.topics.find((topic) => topic.tag === tag), { tag, accepted: 2, attempts: 3, accuracy: 2 / 3 });
  }
  assert.equal(readPracticeStats(db, alex, Date.parse("2026-12-03T16:30:00Z")).streak, 0);
});

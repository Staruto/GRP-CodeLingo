import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import nextHeaders from "next/headers";
import { NextResponse } from "next/server";
import { createSession, deleteUserSessions, findSessionUser } from "../src/db/sessions";
import { login } from "../src/server/login";
import { getSessionUser, logout, startSession } from "../src/server/sessions";
import { verify } from "argon2";
import { openDatabase } from "../src/db/connection";
import { devProfile } from "../src/db/dev-profile";
import { migrate } from "../src/db/migrate";
import { findUser, recordSubmission } from "../src/db/practice";
import { seed } from "../src/db/seed";
import { getCurrentUser, getPersonalSubmissions } from "../src/server/practice";
import { getEditorial } from "../src/server/editorial";
import { getMockProblem, getMockProblems, mockProblemSlugs } from "../src/server/mock-practice";
import { registerAccount } from "../src/server/register-account";
import { verifyLoginCredentials } from "../src/server/verify-login-credentials";

function accountDatabase(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), "codelingo-accounts-"));
  const path = join(directory, "accounts.sqlite");
  const environment = {
    NODE_ENV: "development",
    CODELINGO_DATA_SOURCE: "sqlite",
    CODELINGO_DB_PATH: path,
  };
  const previous = Object.fromEntries(Object.keys(environment).map((name) => [name, process.env[name]]));
  const db = openDatabase(path, true);
  Object.assign(process.env, environment);
  t.after(() => {
    db.close();
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    rmSync(directory, { recursive: true, force: true });
  });

  migrate(db);
  seed(db);
  return db;
}

function sessionCookies(t: TestContext) {
  const jar = new NextResponse().cookies;
  t.mock.method(nextHeaders, "cookies", async () => jar);
  return jar;
}

test("sessions store only hashes, expire at the deadline and revoke per user", (t) => {
  const db = accountDatabase(t);
  const alex = findUser(db, "alex")!;
  db.exec("INSERT INTO users (username, display_name, time_zone, created_at) VALUES ('sam', 'Sam', 'UTC', 0)");
  const sam = findUser(db, "sam")!;
  const first = createSession(db, alex.id, 100);
  const second = createSession(db, alex.id, 200);
  const other = createSession(db, sam.id, 300);
  assert.notEqual(first.token, second.token);
  assert.equal(Buffer.from(first.token, "base64url").length, 32);
  assert.equal(first.expiresAt, 100 + 7 * 86_400_000);
  const rows = db.prepare("SELECT * FROM sessions");
  assert.equal(rows.all().length, 3);
  assert.ok(!JSON.stringify(rows.all()).includes(first.token));
  assert.deepEqual(findSessionUser(db, first.token, first.expiresAt - 1), alex);
  assert.equal(findSessionUser(db, "unknown"), null);
  assert.equal(findSessionUser(db, first.token, first.expiresAt), null);
  assert.equal(rows.all().length, 2);
  deleteUserSessions(db, alex.id);
  assert.equal(findSessionUser(db, second.token, first.expiresAt), null);
  assert.deepEqual(findSessionUser(db, other.token, first.expiresAt), sam);
  db.prepare("DELETE FROM users WHERE id = ?").run(sam.id);
  assert.equal(rows.all().length, 0);
});

test("SQLite sessions set a fixed cookie and logout clears it and revokes the token", async (t) => {
  const db = accountDatabase(t);
  const jar = sessionCookies(t);
  const alex = findUser(db, "alex")!;
  assert.equal(await getSessionUser(), null);
  await startSession(alex.id);
  const cookie = jar.get("codelingo_session");
  assert.ok(cookie);
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, "lax");
  assert.equal(cookie.path, "/");
  assert.equal(cookie.secure, false);
  assert.equal(Number(cookie.expires), db.prepare("SELECT expires_at FROM sessions").get()?.expires_at);
  assert.deepEqual(await getSessionUser(), alex);
  await logout();
  assert.equal(jar.get(cookie.name)?.value, "");
  assert.equal(findSessionUser(db, cookie.value), null);
  await logout();
  assert.equal(await getSessionUser(), null);
});

test("mock mode skips session storage and request cookies", async (t) => {
  const db = accountDatabase(t);
  delete process.env.CODELINGO_DATA_SOURCE;
  await startSession(findUser(db, "alex")!.id);
  assert.equal(await getSessionUser(), null);
  await logout();
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sessions").get()?.count, 0);
});

test("current user requires a valid SQLite session and keeps the example profile in mock mode", async (t) => {
  const db = accountDatabase(t);
  const jar = sessionCookies(t);
  assert.equal(await getCurrentUser(), null);
  assert.deepEqual(await getPersonalSubmissions(), []);
  assert.equal((await getEditorial("CL001"))?.locked, true);
  jar.set("codelingo_session", "unknown");
  assert.equal(await getCurrentUser(), null);
  const alex = findUser(db, "alex")!;
  const expired = createSession(db, alex.id, 0);
  jar.set("codelingo_session", expired.token);
  assert.equal(await getCurrentUser(), null);
  await startSession(alex.id);
  assert.deepEqual(await getCurrentUser(), alex);
  await logout();
  assert.equal(await getCurrentUser(), null);
  delete process.env.CODELINGO_DATA_SOURCE;
  assert.deepEqual(await getCurrentUser(), devProfile);
});

test("the mock catalogue links file-backed exercises once and marks unfinished previews", () => {
  const catalogue = getMockProblems();
  for (const slug of ["CL001", "CL002", "CL003", "CL004", "CL005", "CL006", "CL007", "CL008", "CL009", "CL010", "CL013", "CL014"]) {
    assert.ok(mockProblemSlugs.includes(slug));
    const entries = catalogue.filter((entry) => entry.slug === slug);
    assert.equal(entries.length, 1);
    const detail = getMockProblem(slug);
    assert.ok(detail);
    assert.deepEqual(entries[0], {
      slug, title: detail.title, difficulty: detail.difficulty, type: detail.type, tags: detail.tags, status: detail.status,
    });
    assert.doesNotMatch(JSON.stringify(detail), /expectedOutput|correctOptionKey/);
  }
  assert.equal(getMockProblem("CL003")?.status, "Solved");
  for (const slug of ["CL011", "CL012"]) {
    assert.equal(catalogue.find((entry) => entry.slug === slug)?.previewOnly, true);
    assert.equal(getMockProblem(slug), null);
  }
  assert.equal(getMockProblem("CL999"), null);
});

test("editorials use this user's attempts on this problem and allow admins to bypass the gate", async (t) => {
  const db = accountDatabase(t);
  const alex = findUser(db, "alex")!;
  sessionCookies(t);
  await startSession(alex.id);
  db.prepare("INSERT INTO users (username, display_name, time_zone, created_at) VALUES ('sam', 'Sam', 'UTC', 0)").run();
  recordSubmission(db, findUser(db, "sam")!.id, "CL001", { type: "Predict Output", text: "19" });
  assert.deepEqual(await getEditorial("CL001"), { title: "Sum of Two Numbers", locked: true });
  assert.equal(await getEditorial("CL999"), null);

  recordSubmission(db, alex.id, "CL001", { type: "Predict Output", text: "0" });
  const afterWA = await getEditorial("CL001");
  assert.ok(afterWA && !afterWA.locked);
  assert.equal(afterWA.answer, "19\n");
  assert.match(afterWA.explanation, /printf/);
  assert.equal((await getEditorial("CL002"))?.locked, true);

  recordSubmission(db, alex.id, "CL002", { type: "Find the Error", optionKey: "b" });
  const afterAC = await getEditorial("CL002");
  assert.ok(afterAC && !afterAC.locked);
  assert.equal(afterAC.answer, "count - 1");
  assert.equal((await getEditorial("CL014"))?.locked, true);
  recordSubmission(db, alex.id, "CL014", { type: "Trace Variables", optionKey: "b" });
  const trace = await getEditorial("CL014");
  assert.ok(trace && !trace.locked);
  assert.equal(trace.answer, "5");
  assert.match(trace.explanation, /second iteration/);
  assert.equal((await getEditorial("CL013"))?.locked, true);
  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(alex.id);
  const asAdmin = await getEditorial("CL013");
  assert.ok(asAdmin && !asAdmin.locked);
  assert.equal(asAdmin.answer, "O(log n)");
  db.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(alex.id);
  assert.deepEqual(await getEditorial("CL013"), { title: "Counting Halvings", locked: true });
});

test("account migration preserves legacy users, roles and practice history", (t) => {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  for (const file of ["001_practice.sql", "002_user_roles.sql"]) {
    db.exec(readFileSync(join("src", "db", "migrations", file), "utf8"));
  }
  db.exec(`
    CREATE TABLE schema_migrations (name TEXT PRIMARY KEY) STRICT;
    INSERT INTO schema_migrations VALUES ('001_practice.sql'), ('002_user_roles.sql');
    INSERT INTO users (id, username, display_name, time_zone, created_at, role)
    VALUES (1, 'alex', 'Alex', 'Asia/Shanghai', 100, 'user'),
           (2, 'LegacyAdmin', 'Legacy Admin', 'UTC', 101, 'admin');
    INSERT INTO problems (id, slug, title, question_type, difficulty, statement_markdown, example_code, code_language)
    VALUES (1, 'CL001', 'Legacy Problem', 'Predict Output', 'Easy', 'Predict the output.', '', 'c');
    INSERT INTO submissions (id, user_id, problem_id, verdict, submitted_at, submitted_text)
    VALUES ('legacy-attempt', 1, 1, 'AC', 200, '19');
  `);

  const users = db.prepare("SELECT id, username, display_name, time_zone, created_at, role FROM users ORDER BY id");
  const submissions = db.prepare("SELECT * FROM submissions");
  const legacyUsers = users.all();
  const legacySubmissions = submissions.all();
  migrate(db);
  migrate(db);

  assert.deepEqual(users.all(), legacyUsers);
  assert.deepEqual(db.prepare("SELECT * FROM sessions").all(), []);
  assert.deepEqual(submissions.all(), legacySubmissions);
  const credentials = db.prepare("SELECT email, password_hash FROM users").all();
  assert.ok(credentials.every(({ email, password_hash }) => email === null && password_hash === null));
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

const registration = {
  username: "  New_User  ",
  email: "  Student@Example.COM  ",
  password: "  test password with spaces  ",
};

function loginForm() {
  const form = new FormData();
  form.set("username", registration.username);
  form.set("password", registration.password);
  return form;
}

test("registration leaves the visitor signed out until login sets the session and redirects", async (t) => {
  const db = accountDatabase(t);
  const jar = sessionCookies(t);
  assert.ok((await registerAccount(registration)).ok);
  assert.equal(jar.get("codelingo_session"), undefined);

  for (const [returnTo, expected] of [
    ["", "/"],
    ["/problems/CL001?from=list#example", "/problems/CL001?from=list#example"],
    ["https://example.com", "/"],
    ["//example.com", "/"],
    ["/\\example.com", "/"],
    ["/\t/example.com", "/"],
    ["/a/..//example.com", "/"],
    ["/%2fexample.com", "/"],
  ]) {
    const form = loginForm();
    if (returnTo) form.set("returnTo", returnTo);
    assert.deepEqual(await login(form), { ok: true, destination: expected });
    assert.ok(jar.get("codelingo_session")?.httpOnly);
    assert.deepEqual(await getCurrentUser(), findUser(db, "new_user"));
    await logout();
  }
});

test("wrong password and unknown username have identical errors and never start sessions", async (t) => {
  const db = accountDatabase(t);
  const jar = sessionCookies(t);
  assert.ok((await registerAccount(registration)).ok);
  const wrong = loginForm();
  wrong.set("password", "incorrect password");
  const missing = loginForm();
  missing.set("username", "missing");
  for (const form of [wrong, missing]) {
    assert.deepEqual(await login(form), { ok: false, error: "invalid-credentials" });
    assert.equal(jar.get("codelingo_session"), undefined);
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sessions").get()?.count, 0);
});

test("registers a user with a normalized email and a salted Argon2id hash", async (t) => {
  const db = accountDatabase(t);
  const result = await registerAccount({ ...registration, role: "admin" });
  assert.ok(result.ok);
  const { id } = result.account;
  assert.deepEqual(result.account, { id, username: "new_user", displayName: "new_user" });
  assert.deepEqual(findUser(db, "new_user"), { ...result.account, role: "user", timeZone: "UTC" });

  const select = db.prepare("SELECT email, password_hash FROM users WHERE id = ?");
  const row = select.get(id);
  assert.equal(row?.email, "student@example.com");
  assert.equal(typeof row?.password_hash, "string");
  const hash = String(row?.password_hash);
  assert.notEqual(hash, registration.password);
  assert.match(hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  assert.equal(await verify(hash, registration.password), true);
  assert.equal(await verify(hash, registration.password.trim()), false);

  const second = await registerAccount({ ...registration, username: "another", email: "another@example.com" });
  assert.ok(second.ok);
  const secondHash = String(select.get(second.account.id)?.password_hash);
  assert.notEqual(secondHash.split("$")[4], hash.split("$")[4]);
  assert.equal(await verify(secondHash, registration.password), true);
});

test("rejects duplicate usernames and emails case-insensitively, including concurrent requests", async (t) => {
  const db = accountDatabase(t);
  const conflict = { ok: false, error: "account-conflict" };
  assert.deepEqual(await registerAccount({ ...registration, username: "ALEX" }), conflict);
  const results = await Promise.all([
    registerAccount(registration),
    registerAccount({ ...registration, username: "NEW_USER", email: "different@example.com" }),
  ]);
  assert.equal(results.filter(({ ok }) => ok).length, 1);
  assert.deepEqual(results.find(({ ok }) => !ok), conflict);
  const winner = results[0].ok ? registration.email : "different@example.com";
  assert.deepEqual(await registerAccount({ ...registration, username: "different", email: winner.toUpperCase() }), conflict);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users").get()?.count, 2);

  const insert = db.prepare(`
    INSERT INTO users (username, email, display_name, time_zone, created_at) VALUES (?, ?, '', 'UTC', 0)
  `);
  assert.throws(() => insert.run("NEW_USER", "third@example.com"), /UNIQUE constraint failed/);
  assert.throws(() => insert.run("different", winner.trim().toUpperCase()), /UNIQUE constraint failed/);
});

test("invalid registration inputs and mock mode do not create accounts", async (t) => {
  const db = accountDatabase(t);
  for (const input of [
    null, [], {}, { ...registration, username: 1 }, { ...registration, username: "ab" },
    { ...registration, username: "x".repeat(65) }, { ...registration, email: null },
    { ...registration, email: "user@example" }, { ...registration, email: "user@.example.com" },
    { ...registration, email: "x".repeat(321) },
    { ...registration, password: "" }, { ...registration, password: "x".repeat(257) },
    { ...registration, password: registration.password + "\0" },
  ]) {
    assert.deepEqual(await registerAccount(input), { ok: false, error: "invalid-input" });
  }
  delete process.env.CODELINGO_DATA_SOURCE;
  assert.deepEqual(await registerAccount(registration), { ok: false, error: "unsupported" });
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users").get()?.count, 1);
});

test("verification alone keeps the active session and switching sessions isolates personal history", async (t) => {
  const db = accountDatabase(t);
  const result = await registerAccount(registration);
  assert.ok(result.ok);
  sessionCookies(t);
  await startSession(findUser(db, "alex")!.id);
  const profile = await getCurrentUser();
  assert.ok(profile && profile.username === "alex");
  const answer = { type: "Predict Output", text: "19" } as const;
  const alexSubmission = recordSubmission(db, profile.id, "CL001", answer);
  assert.ok(alexSubmission);
  const newSubmission = recordSubmission(db, result.account.id, "CL001", answer);
  assert.ok(newSubmission);
  const credentials = { username: "  NEW_USER  ", password: registration.password };
  assert.deepEqual(await verifyLoginCredentials(credentials), {
    ok: true, account: { ...result.account, role: "user" },
  });

  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(result.account.id);
  assert.deepEqual(await verifyLoginCredentials(credentials), {
    ok: true, account: { ...result.account, role: "admin" },
  });
  assert.deepEqual(await getCurrentUser(), profile);
  assert.deepEqual((await getPersonalSubmissions()).map(({ id }) => id), [alexSubmission]);

  await logout();
  await startSession(result.account.id);
  assert.deepEqual(await getCurrentUser(), { ...result.account, role: "admin", timeZone: "UTC" });
  assert.deepEqual((await getPersonalSubmissions()).map(({ id }) => id), [newSubmission]);
  await logout();
  assert.deepEqual(await getPersonalSubmissions(), []);
});

test("returns the same error for an incorrect password, unknown username, and legacy account", async (t) => {
  accountDatabase(t);
  assert.equal((await registerAccount(registration)).ok, true);
  const error = { ok: false, error: "invalid-credentials" };
  assert.deepEqual(await verifyLoginCredentials({ username: "new_user", password: registration.password.trim() }), error);
  assert.deepEqual(await verifyLoginCredentials({ username: "missing", password: registration.password }), error);
  assert.deepEqual(await verifyLoginCredentials({ username: "Alex", password: registration.password }), error);
});

test("rejects malformed credentials and does not report success in mock mode", async (t) => {
  accountDatabase(t);
  const { password } = registration;
  for (const input of [
    undefined, "new_user", [], {}, { username: "new_user" }, { username: null, password },
    { username: "user@example.com", password }, { username: "x".repeat(65), password },
    { username: "new_user", password: 123 }, { username: "new_user", password: "x".repeat(257) },
    { username: "new_user", password: password + "\0" },
  ]) {
    assert.deepEqual(await verifyLoginCredentials(input), { ok: false, error: "invalid-input" });
  }

  assert.equal((await registerAccount(registration)).ok, true);
  delete process.env.CODELINGO_DATA_SOURCE;
  assert.deepEqual(await verifyLoginCredentials(registration), { ok: false, error: "unsupported" });
});

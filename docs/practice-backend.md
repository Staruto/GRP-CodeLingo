# Practice backend

Follow the [README setup](../README.md#getting-started) to run CodeLingo locally.

## What runs in each mode

| Feature | Default mock app | Local SQLite practice |
| --- | --- | --- |
| Catalogue | 14 example entries. CL001, CL002, CL013 and CL014 have detail pages. | CL001, CL002, CL013 and CL014 are seeded with complete content. |
| Grading | The answer form is a preview. Sample results are at `/submissions/SUB-001` and `/submissions/SUB-002`. | Submit an answer as Alex and open the saved result at `/submissions/<uuid>`. |
| Submission history | `/submissions` shows labelled prototype attempts. | `/submissions` shows the latest 50 attempts across all users. `/submissions/me` shows the latest 50 for the configured development identity. |
| Home chart | Labelled example counts. | The number of problems Alex first solved each day. |

SQLite runs only in development with `CODELINGO_DATA_SOURCE=sqlite`. The app
resolves a single seeded identity, Alex. Credential checks do not create a login
session or change whose history appears at `/submissions/me`. The local setup
uses the loopback address in the README.

For an existing local database, rerun `npm run db:migrate` to add the user role
while preserving users and submissions. Alex and existing users default to
`user`. The user model also supports `admin` for explicit test fixtures.

Run `npm run db:migrate` to add account credentials to an existing database.
The migration keeps existing roles and practice history. Alex continues to be
the seeded practice identity and has no email or password.

`registerAccount` in `src/server/register-account.ts` accepts a username, email,
and password in local SQLite mode. Usernames use 3–32 ASCII letters, digits,
underscores, or hyphens. Both the username and email are trimmed and lowercased.
Passwords are preserved as entered and must contain at least 15 Unicode code
points and at most 256 UTF-16 code units. New accounts receive the `user` role.
The server stores Argon2id hashes with library-generated salts and the
[OWASP minimum settings](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#argon2id)
of 19 MiB of memory, two passes, and one lane. Registration collects email
without verifying ownership. Mock mode returns `unsupported`.

`verifyLoginCredentials` in `src/server/verify-login-credentials.ts` checks a
username and password in local SQLite mode. It returns a minimal account
summary with the stored role on success, and `invalid-credentials` for an
unknown username or incorrect password. Each call checks credentials only.
Practice continues to use Alex, and mock mode returns `unsupported`.

## Reproduce a practice session

1. Start with a fresh database. For a separate run, set
   `CODELINGO_DB_PATH=data/walkthrough.sqlite` in `.env.local`. Run
   `npm run db:migrate` and `npm run db:seed`, then start or restart the dev server.
2. Open `/problems/CL001`. Submit `20`. The result page shows **Incorrect**,
   and the catalogue shows **Attempted** for CL001. Submit `19` on the same
   problem. The result shows **Correct**, and the catalogue shows **Solved**.
3. Submit `19` again. Open the homepage and expand **View daily data**. Today
   still shows one first solve even though CL001 has two accepted submissions.
4. Open `/problems/CL002`. Choose `count - 1` and submit. The result shows
   the selected expression and **Correct**. The homepage now shows two first
   solves if both exercises were solved on the same practice date.
5. Run `npm run db:seed` again. The script reports zero new problems. A saved
   submission URL still opens after restarting the server.

The default database path is `data/codelingo.sqlite`, relative to the repository
root. The `data/` directory is Git-ignored. A new path gives you a clean
database without removing a teammate's existing test data.

## How data flows

- Pages use typed problem, submission, and stats objects from `src/server/`.
  `getCurrentUser()` resolves Alex for personal history. Public submission
  details show the submitter's username, problem, time, submitted answer, and
  verdict. An unknown submission ID returns a not-found page.
- The [initial migration](../src/db/migrations/001_practice.sql) defines users,
  problems, tags, problem options, answer keys, verdicts, and submissions.
  Problem URLs use stable slugs. SQLite uses integer user and problem keys
  internally, and submissions use UUIDs.
- A Server Action validates and grades each attempt, then appends it with
  verdict `AC` or `WA`. Predict Output comparisons normalize line endings and
  ignore trailing spaces, trailing tabs, and final blank lines. Leading spaces,
  internal spacing, and case still matter. Find the Error, Complexity Analysis and Trace Variables
  compare the selected option's stable key with the stored key. SQLite rejects
  edits and deletes of saved attempts.
- SQLite stores timestamps in UTC. Alex's timezone is `Asia/Shanghai`. The
  monthly chart counts each problem on the date of its first `AC`. Any day with
  an `AC` can extend a streak. Topic accuracy divides accepted attempts by all
  graded attempts for that topic. Streak and topic accuracy are calculated by
  the backend and have no dedicated UI yet.

## Add a problem

1. Add a directory under `content/problems/` with a slug unused by both the
   content and the mock catalogue. See [CL001](../content/problems/CL001/problem.md)
   for Predict Output, [CL002](../content/problems/CL002/problem.md) for Find
   the Error, [CL013](../content/problems/CL013/problem.md) for Complexity Analysis,
   or [CL014](../content/problems/CL014/problem.md) for Trace Variables.
2. Add `problem.md` with YAML front matter for title, type, difficulty, and tags,
   plus a Markdown statement. For single-select questions, include ordered options with
   stable keys. Put the C code in `example.c`. Statements render on the server
   with sanitization and syntax highlighting.
3. Add `answer.json` with `expectedOutput` for Predict Output or
   `correctOptionKey` for single-select questions. Review the statement, code, options,
   and key together. Anyone with repository access can read the committed keys.
4. Run `npm run db:seed` and check the new problem in SQLite mode. The seed
   inserts new slugs and preserves existing problem records and submissions.
   If you change a draft after seeding it, use a fresh local database to verify
   the revised files.

`npm run test:db` exercises migration, reseeding, grading, ownership, and stats
against an in-memory SQLite database. CI also runs lint, the production mock
build, and TypeScript checks.

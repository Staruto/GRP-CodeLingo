import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { problemContentDirectory } from "@/db/content";
import type { CurrentUser, ProblemDetail } from "@/lib/practice";
import { getMockSubmissions } from "./mock-practice";
import { getCurrentUser, getProblem, usesLocalDatabase, withLocalDatabase } from "./practice";

export function canViewEditorial(user: CurrentUser | null, problem: ProblemDetail) {
  if (!user) return false;
  if (user.role === "admin") return true;
  if (usesLocalDatabase()) return problem.status === "Attempted" || problem.status === "Solved";
  return getMockSubmissions().some((attempt) =>
    attempt.username === user.username && attempt.problem.slug === problem.slug);
}

async function readAnswer(problem: ProblemDetail): Promise<string> {
  if (usesLocalDatabase()) {
    const row = withLocalDatabase((db) => db.prepare(`
      SELECT COALESCE(a.expected_output, o.label) AS answer
      FROM problems p JOIN problem_answers a ON a.problem_id = p.id
      LEFT JOIN problem_options o ON o.problem_id = p.id AND o.option_key = a.correct_option_key
      WHERE p.slug = ?
    `).get(problem.slug));
    if (typeof row?.answer === "string") return row.answer;
  } else {
    const { default: key } = await import(`../../content/problems/${problem.slug}/answer.json`);
    const answer = problem.type === "Predict Output" ? key.expectedOutput
      : problem.options.find((option) => option.key === key.correctOptionKey)?.label;
    if (typeof answer === "string") return answer;
  }
  throw new Error(`Missing editorial answer for ${problem.slug}`);
}

export async function getEditorial(slug: string) {
  if (!/^CL\d{3,}$/.test(slug)) return null;
  const problem = await getProblem(slug);
  if (!problem) return null;
  const title = problem.title;
  if (!canViewEditorial(await getCurrentUser(), problem)) return { title, locked: true } as const;

  const answer = await readAnswer(problem);
  const explanation = await readFile(join(problemContentDirectory, slug, "editorial.md"), "utf8");
  return { title, locked: false, answer, explanation } as const;
}

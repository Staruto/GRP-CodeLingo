import "server-only";
import { readdirSync } from "node:fs";
import { problemContentDirectory, readPublicProblem } from "@/db/content";
import { devProfile } from "@/db/dev-profile";
import { problemDifficulties } from "@/lib/practice";
import type {
  PracticeStats, ProblemDetail, ProblemStatus, ProblemSummary, ProfileActivity, SubmissionSummary, SubmissionView,
} from "@/lib/practice";
import { practiceCalendar } from "./practice-stats";
import { isMockSubmissionId, mockSubmissionIds } from "./practice-mode";

const sampleStatuses = new Map<string, ProblemStatus>([
  ["CL001", "Solved"],
  ["CL002", "Attempted"],
  ["CL013", "Not attempted"],
  ["CL014", "Not attempted"],
]);
const cataloguePreviews: readonly ProblemSummary[] = [
  {
    slug: "CL003",
    title: "Counting with a Loop",
    type: "Predict Output",
    difficulty: "Easy",
    tags: ["Loops", "Arithmetic"],
    status: "Solved",
  },
  {
    slug: "CL004",
    title: "A Condition That Never Matches",
    type: "Find the Error",
    difficulty: "Easy",
    tags: ["Conditionals", "Variables"],
    status: "Not attempted",
  },
  {
    slug: "CL005",
    title: "Building a Message",
    type: "Predict Output",
    difficulty: "Medium",
    tags: ["Strings", "Loops"],
    status: "Not attempted",
  },
  {
    slug: "CL006",
    title: "Where Did the Variable Go?",
    type: "Find the Error",
    difficulty: "Medium",
    tags: ["Variables", "Scope", "Functions"],
    status: "Solved",
  },
  {
    slug: "CL007",
    title: "Following Nested Loops",
    type: "Predict Output",
    difficulty: "Medium",
    tags: ["Loops", "Arrays"],
    status: "Solved",
  },
  {
    slug: "CL008",
    title: "Numbers Hidden in Strings",
    type: "Find the Error",
    difficulty: "Medium",
    tags: ["Strings", "Type Conversion"],
    status: "Not attempted",
  },
  {
    slug: "CL009",
    title: "Tracing Recursive Calls",
    type: "Predict Output",
    difficulty: "Hard",
    tags: ["Recursion", "Functions"],
    status: "Not attempted",
  },
  {
    slug: "CL010",
    title: "The Missing Base Case",
    type: "Find the Error",
    difficulty: "Hard",
    tags: ["Recursion", "Conditionals"],
    status: "Solved",
  },
  {
    slug: "CL011",
    title: "Following Shared References",
    type: "Predict Output",
    difficulty: "Hard",
    tags: ["Arrays", "References"],
    status: "Not attempted",
  },
  {
    slug: "CL012",
    title: "A Search That Skips the Answer",
    type: "Find the Error",
    difficulty: "Hard",
    tags: ["Searching", "Arrays", "Indexing"],
    status: "Not attempted",
  },
];

export const mockProblemSlugs = readdirSync(problemContentDirectory, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^CL\d{3,}$/.test(entry.name))
  .map((entry) => entry.name)
  .sort();

export function getMockProblem(slug: string): ProblemDetail | null {
  if (!mockProblemSlugs.includes(slug)) return null;
  const status = sampleStatuses.get(slug) ??
    cataloguePreviews.find((preview) => preview.slug === slug)?.status ??
    "Not attempted";
  return { ...readPublicProblem(slug), status };
}

export function getMockProblems(): readonly ProblemSummary[] {
  const completed = mockProblemSlugs.map((slug) => {
    const { title, type, difficulty, tags, status } = getMockProblem(slug)!;
    return { slug, title, type, difficulty, tags, status };
  });
  const remainingPreviews = cataloguePreviews
    .filter((preview) => !mockProblemSlugs.includes(preview.slug))
    .map((preview) => ({ ...preview, previewOnly: true }));
  return [...completed, ...remainingPreviews].sort((a, b) => a.slug.localeCompare(b.slug));
}

export function getMockSubmission(id: string): SubmissionView | null {
  if (!isMockSubmissionId(id)) return null;
  const first = id === "SUB-001";
  const { slug, title, type } = getMockProblem(first ? "CL001" : "CL002")!;
  return {
    id,
    submittedAt: first ? "2026-11-15T09:42:00Z" : "2026-11-15T09:47:00Z",
    username: devProfile.username,
    problem: { slug, title, type },
    submittedAnswer: first ? "19" : "count + 1",
    verdict: first ? "AC" : "WA",
  };
}

export function getMockSubmissions(): SubmissionSummary[] {
  return mockSubmissionIds.map(getMockSubmission)
    .filter((submission) => submission !== null)
    .map(({ id, submittedAt, username, problem: { slug, title }, verdict }) => ({
      id, submittedAt, username, problem: { slug, title }, verdict,
    }))
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt) || b.id.localeCompare(a.id));
}

export function getMockPracticeStats(now: number, timeZone: string): PracticeStats {
  const { monthLength, day: todayDay, month, year, today, monthLabel, dateOfDay } = practiceCalendar(now, timeZone);
  const days = Array.from({ length: monthLength }, (_, index) => {
    const day = index + 1;
    const solved = day > todayDay ? null : ((day * 11 + (month - 1) * 3 + year) % 9) % 7;
    return { day, date: dateOfDay(day), solved };
  });
  return { days, today, monthLabel, streak: 0, topics: [] };
}

export function getMockProfileActivity(now: number, timeZone: string): ProfileActivity {
  const { day: todayDay, dateOfDay } = practiceCalendar(now, timeZone);
  const days = Array.from({ length: 365 }, (_, index) => {
    const offset = 364 - index;
    const date = dateOfDay(todayDay - offset);
    const ordinal = Date.parse(date) / 86_400_000;
    const hash = Math.abs((ordinal * 37 + 13) % 29);
    let solved = 0;
    if (offset <= 3 || (offset >= 28 && offset <= 36)) {
      solved = 1 + (hash % 5);
    } else if (hash < 10) {
      solved = hash < 4 ? 1 : hash < 7 ? 2 : hash < 9 ? 3 + (hash % 2) : 5;
    }
    const difficulty = solved === 0 ? null : problemDifficulties[(ordinal + solved) % problemDifficulties.length];
    return { date, solved, difficulty };
  });
  let currentStreak = 0;
  for (let index = days.length - 1; index >= 0 && days[index].solved > 0; index--) {
    currentStreak++;
  }
  let longestStreak = 0;
  let run = 0;
  for (const day of days) {
    run = day.solved > 0 ? run + 1 : 0;
    longestStreak = Math.max(longestStreak, run);
  }
  return { days, currentStreak, longestStreak };
}

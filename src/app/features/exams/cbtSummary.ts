import type { ExamQuestionPublic, ExamTest } from "./types";

/** One row of the CBT "Assessment Summary" table. */
export interface CbtSummaryRow {
  name: string;
  total: number;
  answered: number;
  notAnswered: number;
  /** Marked for review, no answer (not evaluated). */
  marked: number;
  /** Answered and marked for review (evaluated). */
  answeredMarked: number;
  notVisited: number;
}

export type CbtPaletteStatus =
  | "not_visited"
  | "not_answered"
  | "answered"
  | "marked_for_review"
  | "answered_marked";

export function cbtPaletteStatus(
  visited: boolean,
  hasAnswer: boolean,
  marked: boolean,
): CbtPaletteStatus {
  if (!visited) return "not_visited";
  if (marked && hasAnswer) return "answered_marked";
  if (marked) return "marked_for_review";
  return hasAnswer ? "answered" : "not_answered";
}

/** The "Assessment Summary" table: the client's design has one row, named after the exam. */
export function buildCbtSummary(
  test: ExamTest,
  questions: ExamQuestionPublic[],
  answers: Record<string, number | null | undefined>,
  markedForReview: string[],
  visited: Record<string, true>,
): CbtSummaryRow[] {
  const marked = new Set(markedForReview);
  const row: CbtSummaryRow = {
    name: test.title,
    total: questions.length,
    answered: 0,
    notAnswered: 0,
    marked: 0,
    answeredMarked: 0,
    notVisited: 0,
  };
  for (const q of questions) {
    const st = cbtPaletteStatus(!!visited[q.id], answers[q.id] != null, marked.has(q.id));
    if (st === "answered") row.answered++;
    else if (st === "answered_marked") row.answeredMarked++;
    else if (st === "marked_for_review") row.marked++;
    else if (st === "not_answered") row.notAnswered++;
    else row.notVisited++;
  }
  return [row];
}

export const cbtSummaryStorageKey = (testId: string, uid: string) =>
  `cbt_summary:${testId}:${uid}`;

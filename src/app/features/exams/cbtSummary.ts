import type { ExamPart, ExamQuestionPublic, ExamTest } from "./types";
import { formatPartLabel } from "./examScoring";

/** One row of the CBT "Assessment Summary" table. */
export interface CbtSectionSummaryRow {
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

/** Sections shown as tabs: the test's parts, or a single section for plain tests. */
export function getCbtSections(
  test: ExamTest,
  questions: ExamQuestionPublic[],
): { id: string; name: string }[] {
  if (test.partsMode === "multi" && test.parts?.length) {
    const parts: ExamPart[] = test.parts.slice().sort((a, b) => a.order - b.order);
    const known = new Set(parts.map((p) => p.id));
    const sections = parts.map((p) => ({ id: p.id, name: formatPartLabel(p) }));
    // Questions with no (or an unknown) part still need a home.
    if (questions.some((q) => !q.partId || !known.has(q.partId))) {
      sections.push({ id: "__other", name: "Other" });
    }
    return sections;
  }
  return [{ id: "__all", name: test.subject?.trim() || "Questions" }];
}

/** Which section a question belongs to (matches `getCbtSections` ids). */
export function cbtSectionIdOf(
  test: ExamTest,
  q: ExamQuestionPublic,
): string {
  if (test.partsMode === "multi" && test.parts?.length) {
    return q.partId && test.parts.some((p) => p.id === q.partId)
      ? q.partId
      : "__other";
  }
  return "__all";
}

export function buildCbtSectionSummary(
  test: ExamTest,
  questions: ExamQuestionPublic[],
  answers: Record<string, number | null | undefined>,
  markedForReview: string[],
  visited: Record<string, true>,
): CbtSectionSummaryRow[] {
  const marked = new Set(markedForReview);
  return getCbtSections(test, questions)
    .map((s) => {
      const row: CbtSectionSummaryRow = {
        name: s.name,
        total: 0,
        answered: 0,
        notAnswered: 0,
        marked: 0,
        answeredMarked: 0,
        notVisited: 0,
      };
      for (const q of questions) {
        if (cbtSectionIdOf(test, q) !== s.id) continue;
        row.total++;
        const st = cbtPaletteStatus(
          !!visited[q.id],
          answers[q.id] != null,
          marked.has(q.id),
        );
        if (st === "answered") row.answered++;
        else if (st === "answered_marked") row.answeredMarked++;
        else if (st === "marked_for_review") row.marked++;
        else if (st === "not_answered") row.notAnswered++;
        else row.notVisited++;
      }
      return row;
    })
    .filter((r) => r.total > 0);
}

export const cbtSummaryStorageKey = (testId: string, uid: string) =>
  `cbt_summary:${testId}:${uid}`;

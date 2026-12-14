/** Pure helpers for the Step 2 "Test Structure" panel. */
export function structureTotals(
  parts: { targetQuestions: number; marksPerQuestion: number }[],
) {
  return {
    parts: parts.length,
    questions: parts.reduce((s, p) => s + (p.targetQuestions || 0), 0),
    marks: parts.reduce(
      (s, p) => s + (p.targetQuestions || 0) * (p.marksPerQuestion || 0),
      0,
    ),
  };
}

export type PartProgress = "completed" | "pending" | "over";

export function partProgress(added: number, target: number): PartProgress {
  if (target > 0 && added === target) return "completed";
  if (added > target) return "over";
  return "pending";
}

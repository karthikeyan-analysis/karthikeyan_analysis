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

/**
 * Global and per-part question numbers: questions are listed part by part
 * (in part order), keeping their current order inside a part.
 */
export function orderAndNumber<T extends { partId?: string }>(
  questions: T[],
  parts?: { id: string; order: number }[],
): (T & { questionNo: number; partQuestionNo?: number })[] {
  const order = new Map((parts || []).map((p) => [p.id, p.order]));
  const sorted = parts?.length
    ? questions
        .map((q, i) => ({ q, i }))
        .sort((a, b) => (order.get(a.q.partId || "") ?? 999) - (order.get(b.q.partId || "") ?? 999) || a.i - b.i)
        .map(({ q }) => q)
    : questions;
  const counters: Record<string, number> = {};
  return sorted.map((q, i) => {
    let partQuestionNo: number | undefined;
    if (parts?.length && q.partId) partQuestionNo = counters[q.partId] = (counters[q.partId] || 0) + 1;
    return { ...q, questionNo: i + 1, ...(partQuestionNo ? { partQuestionNo } : {}) };
  });
}

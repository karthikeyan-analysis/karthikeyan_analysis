/**
 * Pure summary numbers for the results screen tiles.
 * "Students" = everyone who opened the test; "not completed" = still in
 * progress (never submitted). Score statistics use submitted attempts only.
 */
export interface SummaryRowInput {
  status: string;
  grandTotalMarks: number;
  maxMarks?: number;
  percentage?: number | null;
}

export interface ResultSummary {
  students: number;
  submitted: number;
  notCompleted: number;
  highestScore: number | null;
  averageScore: number | null;
  averagePercent: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function resultSummary(rows: SummaryRowInput[]): ResultSummary {
  const submitted = rows.filter((r) => r.status === "submitted");
  const scores = submitted
    .map((r) => Number(r.grandTotalMarks))
    .filter((n) => Number.isFinite(n));
  const pcts = submitted
    .map((r) => r.percentage)
    .filter((p): p is number => typeof p === "number" && Number.isFinite(p));

  return {
    students: rows.length,
    submitted: submitted.length,
    notCompleted: rows.length - submitted.length,
    highestScore: scores.length ? round2(Math.max(...scores)) : null,
    averageScore: scores.length
      ? round2(scores.reduce((a, b) => a + b, 0) / scores.length)
      : null,
    averagePercent: pcts.length
      ? round2(pcts.reduce((a, b) => a + b, 0) / pcts.length)
      : null,
  };
}

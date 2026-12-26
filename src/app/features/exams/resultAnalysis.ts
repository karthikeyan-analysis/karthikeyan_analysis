/** Numbers behind the Subject / Question / Performance tabs on the results page. Pure. */

export interface AnalysisQuestion {
  id: string;
  marks: number;
  partId?: string;
  text?: string;
}

export interface AnalysisAttempt {
  status: string;
  answers?: Record<string, number | null | undefined>;
}

export interface QuestionStat {
  id: string;
  questionNo: number;
  text: string;
  correct: number;
  wrong: number;
  unanswered: number;
  /** Share of submitted students who got it right, 0–100. */
  accuracy: number;
  difficulty: "Easy" | "Moderate" | "Hard";
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function questionStats(
  questions: AnalysisQuestion[],
  correctById: Map<string, number>,
  attempts: AnalysisAttempt[],
): QuestionStat[] {
  const submitted = attempts.filter((a) => a.status === "submitted");
  return questions.map((q, i) => {
    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    const key = correctById.get(q.id);
    for (const a of submitted) {
      const chosen = a.answers?.[q.id];
      if (chosen == null) unanswered++;
      else if (chosen === key) correct++;
      else wrong++;
    }
    const accuracy = submitted.length ? round1((correct / submitted.length) * 100) : 0;
    return {
      id: q.id,
      questionNo: i + 1,
      text: q.text || "",
      correct,
      wrong,
      unanswered,
      accuracy,
      difficulty: accuracy >= 70 ? "Easy" : accuracy >= 40 ? "Moderate" : "Hard",
    };
  });
}

export interface SectionStat {
  label: string;
  questions: number;
  maxMarks: number;
  averageMarks: number;
  highestMarks: number;
  accuracy: number;
}

/** One row per part (or one row for the whole test when it has no parts). */
export function sectionStats(
  sections: { id?: string; label: string }[],
  questions: AnalysisQuestion[],
  correctById: Map<string, number>,
  attempts: AnalysisAttempt[],
): SectionStat[] {
  const submitted = attempts.filter((a) => a.status === "submitted");
  return sections.map((section) => {
    const own = section.id ? questions.filter((q) => q.partId === section.id) : questions;
    const scores = submitted.map((a) => own.reduce((sum, q) => sum + (a.answers?.[q.id] != null && a.answers[q.id] === correctById.get(q.id) ? q.marks || 0 : 0), 0));
    const rights = submitted.reduce((n, a) => n + own.filter((q) => a.answers?.[q.id] != null && a.answers[q.id] === correctById.get(q.id)).length, 0);
    const possible = own.length * submitted.length;
    return {
      label: section.label,
      questions: own.length,
      maxMarks: own.reduce((sum, q) => sum + (q.marks || 0), 0),
      averageMarks: scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
      highestMarks: scores.length ? Math.max(...scores) : 0,
      accuracy: possible ? round1((rights / possible) * 100) : 0,
    };
  });
}

export const SCORE_BANDS = [
  { label: "0 – 20%", min: 0, max: 20 },
  { label: "20 – 40%", min: 20, max: 40 },
  { label: "40 – 60%", min: 40, max: 60 },
  { label: "60 – 80%", min: 60, max: 80 },
  { label: "80 – 100%", min: 80, max: Infinity },
] as const;

/** How many students fall in each percentage band (lower bound inclusive). */
export function scoreBands(percentages: (number | null | undefined)[]): { label: string; count: number }[] {
  const valid = percentages.filter((p): p is number => typeof p === "number" && Number.isFinite(p));
  return SCORE_BANDS.map((b) => ({ label: b.label, count: valid.filter((p) => Math.max(0, p) >= b.min && Math.max(0, p) < b.max).length }));
}

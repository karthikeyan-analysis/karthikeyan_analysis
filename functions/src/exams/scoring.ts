/**
 * Server copy of computeAttemptScore in src/app/features/exams/examScoring.ts
 * (used there by the admin force-submit). Keep the two in step.
 */

export interface ScoringQuestion {
  id: string;
  marks: number;
  partId?: string;
}

export interface PartResult {
  attempted: number;
  correct: number;
  wrong: number;
  unanswered: number;
  marksObtained: number;
  maxMarks: number;
}

export function computeAttemptScore(params: {
  questions: ScoringQuestion[];
  correctIndexById: Map<string, number>;
  answers: Record<string, number | null | undefined>;
  negativeMarkPerWrong?: number;
  parts?: { id: string }[];
}) {
  const neg = params.negativeMarkPerWrong || 0;
  let score = 0;
  let maxScore = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  const partResults: Record<string, PartResult> | undefined = params.parts?.length
    ? Object.fromEntries(
        params.parts.map((p) => [
          p.id,
          { attempted: 0, correct: 0, wrong: 0, unanswered: 0, marksObtained: 0, maxMarks: 0 },
        ]),
      )
    : undefined;

  for (const q of params.questions) {
    maxScore += q.marks;
    const part = partResults && q.partId ? partResults[q.partId] : undefined;
    if (part) part.maxMarks += q.marks;

    const selected = params.answers[q.id];
    if (selected == null) {
      unansweredCount++;
      if (part) part.unanswered++;
      continue;
    }
    const correct = params.correctIndexById.get(q.id);
    if (correct == null) continue;
    if (selected === correct) {
      score += q.marks;
      correctCount++;
      if (part) {
        part.attempted++;
        part.correct++;
        part.marksObtained += q.marks;
      }
    } else {
      score -= neg;
      wrongCount++;
      if (part) {
        part.attempted++;
        part.wrong++;
        part.marksObtained -= neg;
      }
    }
  }

  score = Math.max(0, score);
  for (const part of Object.values(partResults || {})) {
    part.marksObtained = Math.max(0, part.marksObtained);
  }

  return { score, maxScore, correctCount, wrongCount, unansweredCount, partResults };
}

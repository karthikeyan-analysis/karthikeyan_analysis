import type { MobileMonitoringMode } from "../monitoring/monitorTypes";
import type { ExamQuestionPublic, ExamTest } from "./types";

export interface ReviewReadiness {
  ready: boolean;
  /** Stop publishing. */
  blockers: string[];
  /** Worth a look, but publishing is allowed. */
  warnings: string[];
}

/** Decides what the Review & Publish step says about a test. Pure. */
export function reviewReadiness(params: {
  test: Pick<
    ExamTest,
    "startAt" | "endAt" | "scheduleSet" | "durationMinutes" | "accessPasswordHash" | "partsMode" | "parts" | "title" | "batchId" | "batchIds"
  >;
  questions: Pick<ExamQuestionPublic, "partId">[];
  /** How many questions have an answer key saved. */
  keyedCount: number;
}): ReviewReadiness {
  const { test, questions, keyedCount } = params;
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (!test.title?.trim()) blockers.push("The test has no name.");
  if (!(test.batchIds?.length || test.batchId)) blockers.push("No batch is selected.");
  if (questions.length === 0) blockers.push("The test has no questions.");
  if (!test.accessPasswordHash) blockers.push("No passcode is set (Step 3 – Settings).");

  const start = new Date(test.startAt).getTime();
  const end = new Date(test.endAt).getTime();
  if (test.scheduleSet === false) {
    blockers.push("The test date and time are not chosen yet (Step 3 – Settings).");
  } else if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    blockers.push("The schedule is invalid: the end time must be after the start time.");
  }
  if ((test.durationMinutes || 0) < 1) blockers.push("The time limit must be at least 1 minute.");
  else if ((test.durationMinutes || 0) < 5) warnings.push("The time limit is very short.");

  const missingKeys = questions.length - keyedCount;
  if (questions.length > 0 && missingKeys > 0) {
    warnings.push(
      `${missingKeys} question${missingKeys === 1 ? " has" : "s have"} no correct answer selected. They cannot be scored.`,
    );
  }

  if (test.partsMode === "multi" && test.parts?.length) {
    for (const part of test.parts) {
      if (!part.targetQuestions) continue;
      const added = questions.filter((q) => q.partId === part.id).length;
      if (added !== part.targetQuestions) {
        warnings.push(`${part.label}: ${added} of ${part.targetQuestions} planned questions added.`);
      }
    }
    const unassigned = questions.filter((q) => !q.partId).length;
    if (unassigned > 0) {
      warnings.push(`${unassigned} question${unassigned === 1 ? " is" : "s are"} not assigned to a part.`);
    }
  }

  return { ready: blockers.length === 0, blockers, warnings };
}

export function monitoringLabel(mode: MobileMonitoringMode | undefined): string {
  if (mode === "required") return "Live Video Monitoring – ON";
  if (mode === "optional") return "Live Video Monitoring – Optional";
  return "Off";
}

/** "25 Dec 2026 | 08:00 PM – 09:30 PM" (end date shown too when it is another day). */
export function scheduleLabel(startIso: string, endIso: string): string {
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return "—";
  const date = (d: Date) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const time = (d: Date) => d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  return s.toDateString() === e.toDateString()
    ? `${date(s)} | ${time(s)} – ${time(e)}`
    : `${date(s)} ${time(s)} – ${date(e)} ${time(e)}`;
}

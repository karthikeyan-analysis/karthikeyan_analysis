import type {
  Worksheet,
  WorksheetQuestion,
  WorksheetSubmission,
} from "./worksheetTypes";

export type WorksheetPhase = "draft" | "upcoming" | "ongoing" | "completed";

/** Where a worksheet is in its schedule. Pure. */
export function worksheetPhase(
  ws: Pick<Worksheet, "status" | "startAtMs" | "endAtMs">,
  nowMs: number,
): WorksheetPhase {
  if (ws.status !== "published") return "draft";
  if (nowMs < ws.startAtMs) return "upcoming";
  if (nowMs > ws.endAtMs) return "completed";
  return "ongoing";
}

/**
 * A student's personal deadline: duration after they press Start, but never
 * later than the worksheet window. Mirrors the Firestore rule.
 */
export function submissionDeadlineMs(
  ws: Pick<Worksheet, "durationMinutes" | "endAtMs">,
  startedAtMs: number,
): number {
  return Math.min(ws.endAtMs, startedAtMs + ws.durationMinutes * 60_000);
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, "0");
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

export function maxMarksOf(questions: Pick<WorksheetQuestion, "marks">[]): number {
  return round2(questions.reduce((s, q) => s + (Number(q.marks) || 0), 0));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Keeps a typed mark between 0 and the question's maximum (blank/NaN → 0). */
export function clampMark(value: unknown, max: number): number {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  if (!Number.isFinite(n)) return 0;
  return round2(Math.min(Math.max(0, n), Math.max(0, max)));
}

export function totalFromMarks(
  questions: Pick<WorksheetQuestion, "id" | "marks">[],
  marks: Record<string, number> | undefined,
): number {
  return round2(
    questions.reduce((s, q) => s + clampMark(marks?.[q.id], q.marks), 0),
  );
}

export function answeredCount(
  questions: Pick<WorksheetQuestion, "id">[],
  answers: WorksheetSubmission["answers"] | undefined,
): number {
  return questions.filter((q) => answers?.[q.id]?.url).length;
}

export interface WorksheetStats {
  total: number;
  active: number;
  ongoing: number;
  completed: number;
  pendingEvaluation: number;
}

/** Tiles on the Worksheet Management page. Active = published and not yet over. */
export function worksheetStats(
  list: Pick<Worksheet, "status" | "startAtMs" | "endAtMs">[],
  pendingEvaluation: number,
  nowMs: number,
): WorksheetStats {
  let active = 0;
  let ongoing = 0;
  let completed = 0;
  for (const ws of list) {
    const phase = worksheetPhase(ws, nowMs);
    if (phase === "upcoming" || phase === "ongoing") active++;
    if (phase === "ongoing") ongoing++;
    if (phase === "completed") completed++;
  }
  return { total: list.length, active, ongoing, completed, pendingEvaluation };
}

export interface WorksheetDraftIssue {
  field: string;
  message: string;
}

/** What must be fixed before a worksheet can be published. Pure. */
export function validateWorksheetForPublish(
  ws: Pick<
    Worksheet,
    "title" | "subject" | "batchIds" | "durationMinutes" | "startAtMs" | "endAtMs" | "questions" | "questionPaperUrl"
  >,
): WorksheetDraftIssue[] {
  const issues: WorksheetDraftIssue[] = [];
  if (!ws.title.trim()) issues.push({ field: "title", message: "Worksheet title is required." });
  if (!ws.subject.trim()) issues.push({ field: "subject", message: "Subject is required." });
  if (!ws.batchIds.length) issues.push({ field: "batchIds", message: "Select at least one batch." });
  if (!(ws.durationMinutes >= 1)) issues.push({ field: "durationMinutes", message: "Duration must be at least 1 minute." });
  if (!Number.isFinite(ws.startAtMs) || !Number.isFinite(ws.endAtMs) || ws.endAtMs <= ws.startAtMs) {
    issues.push({ field: "schedule", message: "End time must be after the start time." });
  } else if ((ws.endAtMs - ws.startAtMs) / 60_000 < ws.durationMinutes) {
    issues.push({ field: "schedule", message: "The time window is shorter than the duration." });
  }
  if (!ws.questions.length) issues.push({ field: "questions", message: "Add at least one question." });
  ws.questions.forEach((q, i) => {
    // With an attached question paper the wording lives in the PDF.
    if (!q.text.trim() && !q.imageUrl && !ws.questionPaperUrl) {
      issues.push({ field: `q${i}`, message: `Question ${i + 1} is empty.` });
    }
    if (!(q.marks > 0)) {
      issues.push({ field: `q${i}`, message: `Question ${i + 1} needs marks greater than 0.` });
    }
  });
  return issues;
}

/**
 * Makes the list `count` long. Extra rows are blank; when shrinking, only
 * blank rows at the end are removed, so typed questions are never lost.
 */
export function resizeQuestions<T extends Pick<WorksheetQuestion, "text" | "imageUrl">>(
  questions: T[],
  count: number,
  blank: () => T,
): T[] {
  if (!Number.isFinite(count) || count < 0) return questions;
  const target = Math.min(100, Math.floor(count));
  const out = [...questions];
  while (out.length < target) out.push(blank());
  while (out.length > target && !out[out.length - 1].text.trim() && !out[out.length - 1].imageUrl) out.pop();
  return out;
}

/** Combine a date (yyyy-mm-dd) and time (HH:mm) in the browser's zone. */
export function combineDateTime(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Deterministic per-student shuffle so a refresh does not reorder questions. Pure. */
export function orderQuestions<T extends { id: string }>(
  questions: T[],
  randomize: boolean,
  seed: string,
): T[] {
  if (!randomize) return questions;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const out = [...questions];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

import type {
  ActivityDoc,
  AttendanceRow,
  AttendanceStatus,
  AttendanceSummary,
  RecordedSummary,
  StudyMaterialSummary,
  TestRow,
  TestSummary,
} from "./reportTypes";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Share of the class a student must attend to count as Present. */
export const PRESENT_THRESHOLD = 0.75;

/** 0 min → Absent; at least 75% of the class → Present; anything in between → Partial. */
export function attendanceStatus(attendedMin: number, durationMin: number): AttendanceStatus {
  if (!(attendedMin > 0)) return "Absent";
  if (!(durationMin > 0)) return "Present"; // no known length: any attendance counts
  return attendedMin / durationMin >= PRESENT_THRESHOLD ? "Present" : "Partial";
}

/** Planned length if scheduled, else how long the room was actually open. */
export function classDurationMin(cls: {
  scheduledAt?: string;
  scheduledEndAt?: string;
  activeSince?: string;
  endedAt?: string;
}): number {
  const pairs: [string | undefined, string | undefined][] = [
    [cls.scheduledAt, cls.scheduledEndAt],
    [cls.activeSince, cls.endedAt],
  ];
  for (const [a, b] of pairs) {
    if (!a || !b) continue;
    const ms = new Date(b).getTime() - new Date(a).getTime();
    if (Number.isFinite(ms) && ms > 0) return Math.round(ms / 60_000);
  }
  return 0;
}

export function buildAttendanceRows(
  classes: {
    id: string;
    name: string;
    subject?: string;
    scheduledAt?: string;
    scheduledEndAt?: string;
    activeSince?: string;
    endedAt?: string;
    createdAt?: string;
  }[],
  totalSecByClass: Record<string, number>,
): AttendanceRow[] {
  return classes
    .map((c) => {
      const durationMin = classDurationMin(c);
      const attendedMin = Math.round((totalSecByClass[c.id] || 0) / 60);
      return {
        classId: c.id,
        date: c.scheduledAt || c.activeSince || c.createdAt || "",
        title: c.subject ? `${c.subject} – ${c.name}` : c.name,
        durationMin,
        attendedMin: durationMin > 0 ? Math.min(attendedMin, durationMin) : attendedMin,
        status: attendanceStatus(attendedMin, durationMin),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function attendanceSummary(rows: AttendanceRow[]): AttendanceSummary {
  return {
    present: rows.filter((r) => r.status === "Present").length,
    partial: rows.filter((r) => r.status === "Partial").length,
    absent: rows.filter((r) => r.status === "Absent").length,
    totalAttendedMin: rows.reduce((s, r) => s + r.attendedMin, 0),
  };
}

export function buildTestRows(
  tests: { id: string; title: string; startAt?: string; totalQuestions?: number; totalMarks?: number }[],
  attempts: Record<string, { status?: string; score?: number; maxScore?: number } | undefined>,
): TestRow[] {
  return tests
    .map((t) => {
      const a = attempts[t.id];
      const attended = a?.status === "submitted";
      return {
        testId: t.id,
        date: t.startAt || "",
        title: t.title,
        questions: t.totalQuestions || 0,
        marks: attended && typeof a?.score === "number" ? round2(a.score) : null,
        maxMarks: attended ? (a?.maxScore ?? t.totalMarks ?? null) : null,
        status: attended ? ("Attended" as const) : ("Absent" as const),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function testSummary(rows: TestRow[]): TestSummary {
  const attended = rows.filter((r) => r.status === "Attended");
  const totalMarks = round2(attended.reduce((s, r) => s + (r.marks || 0), 0));
  return {
    attended: attended.length,
    absent: rows.length - attended.length,
    totalMarks,
    averageMarks: attended.length ? round2(totalMarks / attended.length) : null,
  };
}

/** Videos + class recordings the student's batch had, against what they watched. */
export function recordedSummary(
  uploadedIds: string[],
  activity: ActivityDoc[],
): RecordedSummary {
  const watchedById = new Map<string, number>();
  for (const a of activity) {
    if (a.kind !== "video" && a.kind !== "recording") continue;
    watchedById.set(a.itemId, (watchedById.get(a.itemId) || 0) + (a.watchedSeconds || 0));
  }
  const ids = new Set(uploadedIds);
  const watched = [...ids].filter((id) => (watchedById.get(id) || 0) > 0).length;
  const totalWatchSeconds = [...ids].reduce((s, id) => s + (watchedById.get(id) || 0), 0);
  return { uploaded: ids.size, watched, notWatched: ids.size - watched, totalWatchSeconds };
}

export function studyMaterialSummary(
  noteIds: string[],
  activity: ActivityDoc[],
  worksheetsUploaded: number,
  worksheetsCompleted: number,
): StudyMaterialSummary {
  const viewed = new Set(activity.filter((a) => a.kind === "note" && (a.views || 0) > 0).map((a) => a.itemId));
  const notes = new Set(noteIds);
  return {
    notesUploaded: notes.size,
    notesViewed: [...notes].filter((id) => viewed.has(id)).length,
    worksheetsUploaded,
    worksheetsCompleted,
  };
}

/** "96 Hrs" / "45 Min" like the design. */
export function formatWatch(seconds: number): string {
  const h = seconds / 3600;
  if (h >= 1) return `${round2(h)} Hrs`;
  return `${Math.round(seconds / 60)} Min`;
}

/** Keep only rows whose ISO date falls inside [from, to] (inclusive, yyyy-mm-dd; blank = open). */
export function withinRange<T extends { date: string }>(rows: T[], from: string, to: string): T[] {
  const lo = from ? new Date(`${from}T00:00:00`).getTime() : -Infinity;
  const hi = to ? new Date(`${to}T23:59:59.999`).getTime() : Infinity;
  return rows.filter((r) => {
    const t = new Date(r.date).getTime();
    return Number.isFinite(t) && t >= lo && t <= hi;
  });
}

export type AttendanceStatus = "Present" | "Partial" | "Absent";

export interface AttendanceRow {
  classId: string;
  date: string; // ISO of the class start
  title: string; // "Statistics – Mean"
  durationMin: number;
  attendedMin: number;
  status: AttendanceStatus;
}

export interface AttendanceSummary {
  present: number;
  partial: number;
  absent: number;
  totalAttendedMin: number;
}

export interface TestRow {
  testId: string;
  date: string;
  title: string;
  questions: number;
  /** null when the student did not attend. */
  marks: number | null;
  maxMarks: number | null;
  status: "Attended" | "Absent";
}

export interface TestSummary {
  attended: number;
  absent: number;
  totalMarks: number;
  /** Mean over attended tests only (matches the design: 425 / 4 = 106.25). */
  averageMarks: number | null;
}

export interface RecordedSummary {
  uploaded: number;
  watched: number;
  notWatched: number;
  totalWatchSeconds: number;
}

export interface StudyMaterialSummary {
  notesUploaded: number;
  notesViewed: number;
  worksheetsUploaded: number;
  worksheetsCompleted: number;
}

export interface ActivityDoc {
  kind: "note" | "video" | "recording";
  itemId: string;
  views?: number;
  watchedSeconds?: number;
}

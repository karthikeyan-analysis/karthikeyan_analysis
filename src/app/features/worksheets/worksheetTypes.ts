/**
 * Worksheets: the admin/mentor writes a question set, students solve it on
 * paper and upload one photo per question before the timer ends. Answers are
 * evaluated by hand (marks per question), so there is no answer key.
 */
export interface WorksheetQuestion {
  id: string;
  text: string;
  imageUrl?: string;
  marks: number;
}

export interface WorksheetSettings {
  /** Close the worksheet for a student when their time ends (always enforced by rules). */
  autoClose: boolean;
  /** Show one question at a time. */
  oneByOne: boolean;
  randomize: boolean;
  /** Student may replace an uploaded answer image. */
  allowReupload: boolean;
}

export type WorksheetStatus = "draft" | "published";

export interface Worksheet {
  id: string;
  title: string;
  subject: string;
  topic: string;
  batchIds: string[];
  durationMinutes: number;
  /** ISO strings for display, epoch ms for security rules. */
  startAt: string;
  endAt: string;
  startAtMs: number;
  endAtMs: number;
  status: WorksheetStatus;
  settings: WorksheetSettings;
  questions: WorksheetQuestion[];
  /** Optional PDF question paper ("Upload PDF (Question Set)"). */
  questionPaperUrl?: string;
  createdBy?: string;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
  publishedAt?: string;
}

export type SubmissionStatus = "in_progress" | "submitted" | "evaluated";

export interface WorksheetAnswer {
  url: string;
  path: string;
  uploadedAt: string;
}

export interface WorksheetSubmission {
  id: string;
  uid: string;
  studentName: string;
  studentId: string;
  studentRecordId?: string;
  batchId: string;
  status: SubmissionStatus;
  startedAt: string;
  submittedAt?: string;
  answers: Record<string, WorksheetAnswer>;
  marks?: Record<string, number>;
  totalMarks?: number;
  maxMarks?: number;
  remarks?: string;
  evaluatedBy?: string;
  evaluatedByName?: string;
  evaluatedAt?: string;
}

export const DEFAULT_WORKSHEET_SETTINGS: WorksheetSettings = {
  autoClose: true,
  oneByOne: true,
  randomize: false,
  allowReupload: false,
};

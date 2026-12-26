import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { db, storage } from "../../../config/firebase";
import { compressImage } from "../exams/imageCompression";
import { clampMark, maxMarksOf, totalFromMarks } from "./worksheetUtils";
import type {
  Worksheet,
  WorksheetAnswer,
  WorksheetSubmission,
} from "./worksheetTypes";

const WS = "worksheets";
const SUBS = "submissions";

export const worksheetDoc = (id: string) => doc(db, WS, id);
const submissionDoc = (wid: string, uid: string) => doc(db, WS, wid, SUBS, uid);
const submissionsCol = (wid: string) => collection(db, WS, wid, SUBS);

function toWorksheet(id: string, data: any): Worksheet {
  return { ...data, id, questions: data.questions ?? [], batchIds: data.batchIds ?? [] } as Worksheet;
}

function toSubmission(id: string, data: any): WorksheetSubmission {
  return { ...data, id, answers: data.answers ?? {} } as WorksheetSubmission;
}

export function newWorksheetId(): string {
  return doc(collection(db, WS)).id;
}

// ── Admin ───────────────────────────────────────────────────────────────────

export async function listWorksheetsForAdmin(): Promise<Worksheet[]> {
  const snap = await getDocs(collection(db, WS));
  return snap.docs
    .map((d) => toWorksheet(d.id, d.data()))
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}

export async function getWorksheet(id: string): Promise<Worksheet | null> {
  const snap = await getDoc(worksheetDoc(id));
  return snap.exists() ? toWorksheet(snap.id, snap.data()) : null;
}

export async function saveWorksheet(
  ws: Omit<Worksheet, "createdAt" | "updatedAt">,
  isNew: boolean,
): Promise<void> {
  const now = new Date().toISOString();
  const payload: any = { ...ws, updatedAt: now };
  delete payload.id;
  if (isNew) payload.createdAt = now;
  if (ws.status === "published" && !ws.publishedAt) payload.publishedAt = now;
  // Firestore rejects undefined.
  Object.keys(payload).forEach((k) => payload[k] === undefined && delete payload[k]);
  await setDoc(worksheetDoc(ws.id), payload, { merge: !isNew });
}

export async function deleteWorksheet(id: string): Promise<void> {
  const subs = await getDocs(submissionsCol(id));
  // Remove submissions first (500 writes per batch).
  for (let i = 0; i < subs.docs.length; i += 400) {
    const batch = writeBatch(db);
    subs.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  await deleteDoc(worksheetDoc(id));
}

export async function uploadWorksheetQuestionImage(wid: string, file: File): Promise<string> {
  const small = await compressImage(file);
  const path = `worksheetQuestions/${wid}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.webp`;
  const r = ref(storage, path);
  await uploadBytes(r, small, { contentType: small.type || "image/webp" });
  return getDownloadURL(r);
}

export async function listSubmissions(wid: string): Promise<WorksheetSubmission[]> {
  const snap = await getDocs(submissionsCol(wid));
  return snap.docs
    .map((d) => toSubmission(d.id, d.data()))
    .sort((a, b) => (a.studentName || "").localeCompare(b.studentName || ""));
}

/** Submitted-but-not-evaluated count across the given worksheets. */
export async function countPendingEvaluation(worksheetIds: string[]): Promise<number> {
  const counts = await Promise.all(
    worksheetIds.map(async (id) => {
      try {
        const snap = await getDocs(query(submissionsCol(id), where("status", "==", "submitted")));
        return snap.size;
      } catch {
        return 0;
      }
    }),
  );
  return counts.reduce((a, b) => a + b, 0);
}

export async function saveEvaluation(params: {
  worksheet: Worksheet;
  submission: WorksheetSubmission;
  marks: Record<string, number>;
  remarks: string;
  evaluator: { id: string; name: string };
}): Promise<{ totalMarks: number; maxMarks: number }> {
  const { worksheet, submission, remarks, evaluator } = params;
  const marks: Record<string, number> = {};
  for (const q of worksheet.questions) marks[q.id] = clampMark(params.marks[q.id], q.marks);
  const totalMarks = totalFromMarks(worksheet.questions, marks);
  const maxMarks = maxMarksOf(worksheet.questions);
  await updateDoc(submissionDoc(worksheet.id, submission.uid), {
    marks,
    totalMarks,
    maxMarks,
    remarks: remarks.trim(),
    status: "evaluated",
    evaluatedBy: evaluator.id,
    evaluatedByName: evaluator.name,
    evaluatedAt: new Date().toISOString(),
    // The rules require a server time from mentors (who evaluated, and when).
    evaluatedAtServer: serverTimestamp(),
  });
  return { totalMarks, maxMarks };
}

// ── Student ─────────────────────────────────────────────────────────────────

export async function listPublishedWorksheetsForBatches(batchIds: string[]): Promise<Worksheet[]> {
  // Equality on status only: no composite index, and it is what the rules require.
  const snap = await getDocs(query(collection(db, WS), where("status", "==", "published")));
  const mine = new Set(batchIds);
  return snap.docs
    .map((d) => toWorksheet(d.id, d.data()))
    .filter((w) => w.batchIds.some((b) => mine.has(b)))
    .sort((a, b) => b.startAtMs - a.startAtMs);
}

export async function getMySubmission(wid: string, uid: string): Promise<WorksheetSubmission | null> {
  const snap = await getDoc(submissionDoc(wid, uid));
  return snap.exists() ? toSubmission(snap.id, snap.data()) : null;
}

export async function listMySubmissions(
  worksheets: Pick<Worksheet, "id">[],
  uid: string,
): Promise<Record<string, WorksheetSubmission>> {
  const out: Record<string, WorksheetSubmission> = {};
  await Promise.all(
    worksheets.map(async (w) => {
      try {
        const s = await getMySubmission(w.id, uid);
        if (s) out[w.id] = s;
      } catch {
        /* not started */
      }
    }),
  );
  return out;
}

export async function startSubmission(params: {
  wid: string;
  uid: string;
  studentName: string;
  studentId: string;
  studentRecordId?: string;
  batchId: string;
}): Promise<void> {
  await setDoc(submissionDoc(params.wid, params.uid), {
    uid: params.uid,
    studentName: params.studentName,
    studentId: params.studentId,
    studentRecordId: params.studentRecordId || "",
    batchId: params.batchId,
    status: "in_progress",
    startedAt: new Date().toISOString(),
    startedAtServer: serverTimestamp(),
    answers: {},
  });
}

export async function uploadAnswerImage(params: {
  wid: string;
  uid: string;
  qid: string;
  file: File;
}): Promise<WorksheetAnswer> {
  const small = await compressImage(params.file);
  const path = `worksheetAnswers/${params.wid}/${params.uid}/${params.qid}_${Date.now()}.webp`;
  const r = ref(storage, path);
  await uploadBytes(r, small, { contentType: small.type || "image/webp" });
  const url = await getDownloadURL(r);
  return { url, path, uploadedAt: new Date().toISOString() };
}

export async function saveAnswer(wid: string, uid: string, qid: string, answer: WorksheetAnswer | null) {
  await updateDoc(submissionDoc(wid, uid), {
    [`answers.${qid}`]: answer ?? deleteField(),
  });
}

export async function removeAnswerFile(path: string) {
  try {
    await deleteObject(ref(storage, path));
  } catch {
    /* already gone */
  }
}

export async function submitSubmission(wid: string, uid: string) {
  await updateDoc(submissionDoc(wid, uid), {
    status: "submitted",
    submittedAt: new Date().toISOString(),
    submittedAtServer: serverTimestamp(),
  });
}

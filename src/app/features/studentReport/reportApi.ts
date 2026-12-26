import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../../../config/firebase";
import type { Student, ContentItem, Video } from "../../context/DataContext";
import { examAttemptsCol, listExamTestsForAdmin } from "../exams/examApi";
import { getExamBatchIds } from "../exams/examBatchUtils";
import { listLiveClassesForAdmin, liveClassAttendanceRef } from "../liveClasses/liveClassApi";
import { getLiveClassBatchIds } from "../liveClasses/liveClassBatchUtils";
import { listSubmissions, listWorksheetsForAdmin } from "../worksheets/worksheetApi";
import type { ActivityDoc, AttendanceRow, RecordedSummary, StudyMaterialSummary, TestRow } from "./reportTypes";
import {
  attendanceSummary,
  buildAttendanceRows,
  buildTestRows,
  recordedSummary,
  studyMaterialSummary,
  testSummary,
  withinRange,
} from "./reportUtils";

export interface StudentReport {
  attendance: AttendanceRow[];
  attendanceTotals: ReturnType<typeof attendanceSummary>;
  tests: TestRow[];
  testTotals: ReturnType<typeof testSummary>;
  recorded: RecordedSummary;
  material: StudyMaterialSummary;
}

const studentBatchIds = (s: Student) =>
  [...new Set([...(s.batchIds || []), s.batchId].filter((x): x is string => !!x && !!x.trim()))];

const overlaps = (a: string[], b: string[]) => a.some((x) => b.includes(x));

/** Videos / notes this student's batches can see. */
const visibleToBatches = (item: { visibilityType: string; batchId?: string; selectedStudents?: string[] }, batchIds: string[], studentDocId: string) =>
  item.visibilityType === "ALL" ||
  (item.visibilityType === "BATCH" && !!item.batchId && batchIds.includes(item.batchId)) ||
  (item.visibilityType === "SELECTIVE" && (item.selectedStudents || []).includes(studentDocId));

export async function loadStudentReport(params: {
  student: Student;
  videos: Video[];
  content: ContentItem[];
  from: string;
  to: string;
}): Promise<StudentReport> {
  const { student, from, to } = params;
  const batchIds = studentBatchIds(student);
  const rid = student.id; // students/{id} === studentRecordId

  const [classes, exams, worksheets, activitySnap] = await Promise.all([
    listLiveClassesForAdmin(),
    listExamTestsForAdmin(),
    listWorksheetsForAdmin(),
    getDocs(query(collection(db, "studentActivity"), where("studentRecordId", "==", rid))),
  ]);
  const activity = activitySnap.docs.map((d) => d.data() as ActivityDoc);

  // ── Live-class attendance ───────────────────────────────────────────────
  const now = Date.now();
  const myClasses = classes.filter(
    (c) =>
      overlaps(getLiveClassBatchIds(c), batchIds) &&
      (c.status !== "scheduled" || (c.scheduledAt && new Date(c.scheduledAt).getTime() < now)),
  );
  const secByClass: Record<string, number> = {};
  await Promise.all(
    myClasses.map(async (c) => {
      try {
        const snap = await getDoc(liveClassAttendanceRef(c.id, rid));
        secByClass[c.id] = snap.exists() ? Number((snap.data() as any).totalDurationSec) || 0 : 0;
      } catch {
        secByClass[c.id] = 0;
      }
    }),
  );
  const attendance = withinRange(buildAttendanceRows(myClasses, secByClass), from, to);

  // ── Tests ───────────────────────────────────────────────────────────────
  const myTests = exams.filter((t) => overlaps(getExamBatchIds(t), batchIds) && t.status !== "draft");
  const attemptByTest: Record<string, { status?: string; score?: number; maxScore?: number }> = {};
  await Promise.all(
    myTests.map(async (t) => {
      try {
        const snap = await getDocs(query(examAttemptsCol(t.id), where("studentRecordId", "==", rid)));
        const best = snap.docs.map((d) => d.data() as any).find((a) => a.status === "submitted") || snap.docs[0]?.data();
        if (best) attemptByTest[t.id] = best as any;
      } catch {
        /* no access / none */
      }
    }),
  );
  // A test that is still open (or not started) is not an absence yet.
  const counted = myTests.filter(
    (t) => attemptByTest[t.id]?.status === "submitted" || new Date(t.endAt).getTime() < now,
  );
  const tests = withinRange(buildTestRows(counted, attemptByTest), from, to);

  // ── Recorded sessions + study material ──────────────────────────────────
  const myVideos = params.videos.filter((v) => visibleToBatches(v, batchIds, rid));
  const myRecordedClasses = myClasses.filter((c) => (c.recordings && c.recordings.length > 0) || c.recordingDownloadUrl);
  const recDated = [
    ...myVideos.map((v) => ({ id: v.id, date: v.uploadDate || "" })),
    ...myRecordedClasses.map((c) => ({ id: c.id, date: c.endedAt || c.scheduledAt || c.createdAt || "" })),
  ];
  const recorded = recordedSummary(withinRange(recDated, from, to).map((r) => r.id), activity);

  const myNotes = params.content.filter((n) => visibleToBatches(n, batchIds, rid));
  const noteIds = withinRange(myNotes.map((n) => ({ id: n.id, date: n.uploadDate || "" })), from, to).map((n) => n.id);

  const myWorksheets = withinRange(
    worksheets.filter((w) => w.status === "published" && overlaps(w.batchIds, batchIds)).map((w) => ({ id: w.id, date: w.startAt })),
    from,
    to,
  );
  let completed = 0;
  await Promise.all(
    myWorksheets.map(async (w) => {
      try {
        const subs = await listSubmissions(w.id);
        if (subs.some((s) => (s.studentRecordId === rid) && s.status !== "in_progress")) completed += 1;
      } catch {
        /* ignore */
      }
    }),
  );
  const material = studyMaterialSummary(noteIds, activity, myWorksheets.length, completed);

  return {
    attendance,
    attendanceTotals: attendanceSummary(attendance),
    tests,
    testTotals: testSummary(tests),
    recorded,
    material,
  };
}

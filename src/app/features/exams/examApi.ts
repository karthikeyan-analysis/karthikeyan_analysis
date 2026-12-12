import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { compressImage } from "./imageCompression";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../../../config/firebase";
import { storage } from "../../../config/firebase";
import {
  allowsPasscodeGuestAccess,
  enrolledStudentsCanAccessTest,
} from "./settings";
import { examIncludesBatch } from "./examBatchUtils";
import { sha256Base64 } from "./password";
import { computeAttemptScore, recomputePartTotals } from "./examScoring";
import type { QuestionMarkOption } from "./examMarks";
import { planQuestionImport, type ImportCandidate } from "./questionImport";
import type {
  ExamAttempt,
  ExamAttemptPartResult,
  ExamGuestProfile,
  ExamQuestionPrivate,
  ExamQuestionPublic,
  ExamTest,
} from "./types";

const TESTS = "examTests";

export function examTestRef(testId: string) {
  return doc(db, TESTS, testId);
}

export function examQuestionsPublicCol(testId: string) {
  return collection(db, TESTS, testId, "questionsPublic");
}

export function newExamQuestionId(testId: string): string {
  return doc(examQuestionsPublicCol(testId)).id;
}

export function examQuestionsPrivateCol(testId: string) {
  return collection(db, TESTS, testId, "questionsPrivate");
}

export function examAttemptRef(testId: string, uid: string) {
  return doc(db, TESTS, testId, "attempts", uid);
}

export function examAttemptsCol(testId: string) {
  return collection(db, TESTS, testId, "attempts");
}

export function examGuestProfileRef(testId: string, uid: string) {
  return doc(db, TESTS, testId, "guestProfiles", uid);
}

export function examGuestProfilesCol(testId: string) {
  return collection(db, TESTS, testId, "guestProfiles");
}

export async function listExamTestsForAdmin(): Promise<ExamTest[]> {
  const snap = await getDocs(
    query(collection(db, TESTS), orderBy("createdAt", "desc")),
  );
  return snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as any),
  })) as ExamTest[];
}

export async function listExamTestsForStudent(params: {
  batchId?: string;
  batchIds?: string[];
  studentRecordId?: string;
}): Promise<ExamTest[]> {
  const targetBatchIds = [
    ...new Set(
      [...(params.batchIds || []), params.batchId].filter(
        (id): id is string => typeof id === "string" && id.trim().length > 0,
      ),
    ),
  ];
  if (targetBatchIds.length === 0) return [];

  // Query legacy single-batch field + multi-batch array for all target batch IDs
  const queries = targetBatchIds.flatMap((bid) => [
    getDocs(query(collection(db, TESTS), where("batchId", "==", bid))),
    getDocs(
      query(collection(db, TESTS), where("batchIds", "array-contains", bid)),
    ),
  ]);

  const snapshots = await Promise.all(queries);
  const byId = new Map<string, ExamTest>();
  for (const snap of snapshots) {
    for (const d of snap.docs) {
      byId.set(d.id, { id: d.id, ...(d.data() as object) } as ExamTest);
    }
  }

  const tests = [...byId.values()];
  const visible = tests.filter((t) => {
    const belongs = targetBatchIds.some((bid) => examIncludesBatch(t, bid));
    if (!belongs) return false;
    if (!enrolledStudentsCanAccessTest(t)) return false;
    if (t.visibility === "SELECTIVE" && params.studentRecordId) {
      return (t.selectedStudentRecordIds || []).includes(
        params.studentRecordId,
      );
    }
    return true;
  });
  return visible.sort(
    (a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime(),
  );
}

/** Published passcode tests open to unenrolled guests. */
export async function listPasscodeGuestExamTests(): Promise<ExamTest[]> {
  const snap = await getDocs(
    query(collection(db, TESTS), orderBy("createdAt", "desc")),
  );
  const tests = snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as any),
  })) as ExamTest[];
  return tests.filter(
    (t) => allowsPasscodeGuestAccess(t) && !t.manuallyClosedAt,
  );
}

export async function verifyExamPasscode(
  test: ExamTest,
  passcode: string,
): Promise<boolean> {
  if (!test.accessPasswordHash) return false;
  const h = await sha256Base64(passcode.trim());
  return h === test.accessPasswordHash;
}

export async function getGuestProfile(
  testId: string,
  uid: string,
): Promise<ExamGuestProfile | null> {
  const snap = await getDoc(examGuestProfileRef(testId, uid));
  if (!snap.exists()) return null;
  return { id: snap.id, ...(snap.data() as any) } as ExamGuestProfile;
}

export async function saveGuestProfile(params: {
  testId: string;
  uid: string;
  name: string;
  email: string;
}): Promise<void> {
  const email = params.email.trim().toLowerCase();
  const name = params.name.trim();
  const now = new Date().toISOString();
  await setDoc(
    examGuestProfileRef(params.testId, params.uid),
    {
      uid: params.uid,
      testId: params.testId,
      name,
      email,
      createdAt: now,
      createdAtServer: serverTimestamp(),
    } satisfies Omit<ExamGuestProfile, "id"> as any,
    { merge: true },
  );
}

export async function createExamTest(
  test: Omit<ExamTest, "id" | "createdAt" | "updatedAt">,
): Promise<string> {
  const batchIds = test.batchIds?.length
    ? test.batchIds
    : test.batchId
      ? [test.batchId]
      : [];
  const docRef = await addDoc(collection(db, TESTS), {
    ...test,
    ...(batchIds.length
      ? { batchId: batchIds[0], batchIds: [...new Set(batchIds)] }
      : {}),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdAtServer: serverTimestamp(),
    updatedAtServer: serverTimestamp(),
  });
  return docRef.id;
}

export async function updateExamTest(
  testId: string,
  updates: Partial<ExamTest>,
) {
  const u = updates as Partial<ExamTest> & {
    accessPasswordHash?: string | null;
    manuallyClosedAt?: string | null;
  };
  const payload: Record<string, any> = {
    ...u,
    updatedAt: new Date().toISOString(),
    updatedAtServer: serverTimestamp(),
  };
  if (u.batchIds?.length) {
    const unique = [...new Set(u.batchIds.filter(Boolean))];
    payload.batchIds = unique;
    payload.batchId = unique[0];
  }
  if (u.accessPasswordHash === null) payload.accessPasswordHash = deleteField();
  if (u.manuallyClosedAt === null) payload.manuallyClosedAt = deleteField();
  await updateDoc(examTestRef(testId), payload as any);
}

export async function setExamManuallyClosed(
  testId: string,
  closed: boolean,
): Promise<void> {
  await updateExamTest(testId, {
    manuallyClosedAt: closed
      ? new Date().toISOString()
      : (null as unknown as string),
  } as Partial<ExamTest> & { manuallyClosedAt: string | null });
}

export async function pauseStudent(testId: string, uid: string): Promise<void> {
  await updateDoc(examTestRef(testId), { pausedUids: arrayUnion(uid) } as any);
}

export async function unpauseStudent(
  testId: string,
  uid: string,
): Promise<void> {
  await updateDoc(examTestRef(testId), { pausedUids: arrayRemove(uid) } as any);
}

export function subscribeToTest(
  testId: string,
  onChange: (data: Record<string, any>) => void,
): () => void {
  return onSnapshot(examTestRef(testId), (snap) => {
    if (snap.exists()) onChange(snap.data() as Record<string, any>);
  });
}

export function subscribeToInProgressAttempts(
  testId: string,
  onChange: (attempts: import("./types").ExamAttempt[]) => void,
): () => void {
  return onSnapshot(
    query(examAttemptsCol(testId), where("status", "==", "in_progress")),
    (snap) => {
      onChange(
        snap.docs.map(
          (d) =>
            ({
              id: d.id,
              ...(d.data() as any),
            }) as import("./types").ExamAttempt,
        ),
      );
    },
  );
}

export async function deleteExamTest(testId: string) {
  await deleteDoc(examTestRef(testId));
  // Note: subcollections require Firebase CLI recursive delete or extension.
}

export async function getExamTest(testId: string): Promise<ExamTest | null> {
  const snap = await getDoc(examTestRef(testId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...(snap.data() as any) } as ExamTest;
}

export async function listPublicQuestions(
  testId: string,
): Promise<ExamQuestionPublic[]> {
  // No limit() and no orderBy(): Firestore's orderBy silently drops docs that
  // lack the field, so fetch every question and sort client-side instead.
  const snap = await getDocs(examQuestionsPublicCol(testId));
  // When the server is unreachable getDocs doesn't throw — it answers from the
  // (empty) local cache, which rendered as a blank "Questions: 0" exam screen.
  if (snap.empty && snap.metadata.fromCache) {
    throw new Error(
      "Could not load questions from the server. Check your internet connection and try again.",
    );
  }
  const questions = snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as any),
  })) as ExamQuestionPublic[];
  return questions.sort((a, b) => {
    const na = Number.isFinite(a.questionNo) ? a.questionNo : Infinity;
    const nb = Number.isFinite(b.questionNo) ? b.questionNo : Infinity;
    if (na !== nb) return na - nb;
    return a.id.localeCompare(b.id);
  });
}

export async function listPrivateQuestions(
  testId: string,
): Promise<ExamQuestionPrivate[]> {
  // Private docs only store the answer key; no questionNo field to order by.
  const snap = await getDocs(examQuestionsPrivateCol(testId));
  return snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as any),
  })) as ExamQuestionPrivate[];
}

export function createQuestionId(testId: string): string {
  return doc(examQuestionsPublicCol(testId)).id;
}

/** Chunked batch save for questions, answer keys, and test totals/parts. */
export async function saveQuestionsBatch(params: {
  testId: string;
  items: {
    questionId: string;
    publicData: Omit<ExamQuestionPublic, "id">;
    privateData?: Omit<ExamQuestionPrivate, "id">;
  }[];
  testUpdates?: Partial<ExamTest>;
}): Promise<void> {
  const { testId, items, testUpdates } = params;
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const item of items) {
    ops.push((batch) => {
      batch.set(
        doc(examQuestionsPublicCol(testId), item.questionId),
        item.publicData,
        { merge: true },
      );
    });
    if (item.privateData) {
      ops.push((batch) => {
        batch.set(
          doc(examQuestionsPrivateCol(testId), item.questionId),
          item.privateData,
          { merge: true },
        );
      });
    }
  }

  if (testUpdates) {
    ops.push((batch) => {
      batch.update(examTestRef(testId), {
        ...testUpdates,
        updatedAt: new Date().toISOString(),
        updatedAtServer: serverTimestamp(),
      } as any);
    });
  }

  // Keep each batch well below Firestore's 500-operation ceiling.
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    for (const apply of ops.slice(i, i + CHUNK_SIZE)) {
      apply(batch);
    }
    await batch.commit();
  }
}

export async function upsertQuestion(params: {
  testId: string;
  questionId?: string;
  publicData: Omit<ExamQuestionPublic, "id">;
  /** Omit when no answer key has been chosen; nothing is written (no default answer). */
  privateData?: Omit<ExamQuestionPrivate, "id">;
}): Promise<string> {
  const id = params.questionId || doc(examQuestionsPublicCol(params.testId)).id;
  await Promise.all([
    setDoc(doc(examQuestionsPublicCol(params.testId), id), params.publicData, {
      merge: true,
    }),
    params.privateData
      ? setDoc(
          doc(examQuestionsPrivateCol(params.testId), id),
          params.privateData,
          { merge: true },
        )
      : Promise.resolve(),
  ]);
  return id;
}

/** Firestore's limit for one atomic batch. */
const MAX_BATCH_WRITES = 500;

export interface ImportQuestionsResult {
  imported: number;
  /** Already present in the target test. */
  skipped: number;
  /** Selected, but deleted from the source test before the import ran. */
  missing: number;
  /** Imported questions that have no answer key. */
  withoutAnswerKey: number;
}

/**
 * Copies questions and their answer keys from other tests into a draft test.
 * Copies get new IDs, so editing them never changes the source. Images are
 * shared by URL (replacing an image on a copy uploads a new file). All writes
 * go in one batch: either everything is imported or nothing is.
 */
export async function importQuestions(params: {
  targetTestId: string;
  selections: { testId: string; questionIds: string[] }[];
  /** Required when the target test has multiple parts. */
  partId?: string;
}): Promise<ImportQuestionsResult> {
  const { targetTestId, selections, partId } = params;
  const target = await getExamTest(targetTestId);
  if (!target) throw new Error("This test no longer exists.");
  if (target.status !== "draft") {
    throw new Error("Questions can only be imported into a draft test.");
  }
  const parts =
    target.partsMode === "multi" && target.parts?.length
      ? target.parts
      : undefined;
  if (parts && !parts.some((p) => p.id === partId)) {
    throw new Error("Choose which part should receive the questions.");
  }

  let missing = 0;
  const candidates: ImportCandidate[] = [];
  for (const selection of selections) {
    if (selection.testId === targetTestId) continue;
    const [questions, keys] = await Promise.all([
      listPublicQuestions(selection.testId),
      listPrivateQuestions(selection.testId),
    ]);
    const wanted = new Set(selection.questionIds);
    const keyById = new Map(keys.map((k) => [k.id, k]));
    const found = questions.filter((q) => wanted.has(q.id));
    missing += wanted.size - found.length;
    for (const question of found) {
      candidates.push({
        sourceTestId: selection.testId,
        question,
        answerKey: keyById.get(question.id),
      });
    }
  }

  const plan = planQuestionImport({
    targetTestId,
    existing: await listPublicQuestions(targetTestId),
    candidates,
    parts,
    partId,
    defaultMarks: target.defaultMarksPerQuestion as QuestionMarkOption,
  });
  const result: ImportQuestionsResult = {
    imported: plan.created.length,
    skipped: plan.skipped,
    missing,
    withoutAnswerKey: plan.created.filter(
      (q) => q.privateData?.correctIndex == null,
    ).length,
  };
  if (plan.created.length === 0) return result;

  // Two docs per new question, one per renumbered question, one for the test.
  const writes = plan.created.length * 2 + plan.renumbered.length + 1;
  if (writes > MAX_BATCH_WRITES) {
    throw new Error(
      "Too many questions for one import. Select fewer and import in groups.",
    );
  }

  const batch = writeBatch(db);
  for (const { publicData, privateData } of plan.created) {
    const id = doc(examQuestionsPublicCol(targetTestId)).id;
    batch.set(doc(examQuestionsPublicCol(targetTestId), id), publicData);
    if (privateData) {
      batch.set(doc(examQuestionsPrivateCol(targetTestId), id), privateData);
    }
  }
  for (const { id, ...numbering } of plan.renumbered) {
    batch.set(doc(examQuestionsPublicCol(targetTestId), id), numbering, {
      merge: true,
    });
  }
  batch.update(examTestRef(targetTestId), {
    totalQuestions: plan.allQuestions.length,
    totalMarks: plan.allQuestions.reduce((sum, q) => sum + q.marks, 0),
    ...(parts ? { parts: recomputePartTotals(parts, plan.allQuestions) } : {}),
    updatedAt: new Date().toISOString(),
    updatedAtServer: serverTimestamp(),
  });
  await batch.commit();
  return result;
}

export async function uploadQuestionImage(params: {
  testId: string;
  questionId: string;
  file: File;
}): Promise<string> {
  const file = await compressImage(params.file);
  const safeName = file.name.replace(/[^\w.\-]+/g, "_");
  const path = `examTests/${params.testId}/questions/${params.questionId}/${Date.now()}_${safeName}`;
  const r = ref(storage, path);
  await uploadBytes(r, file, {
    contentType: file.type || "image/png",
    cacheControl: "public,max-age=31536000,immutable",
  });
  return await getDownloadURL(r);
}

export async function deleteQuestion(testId: string, questionId: string) {
  await Promise.all([
    deleteDoc(doc(examQuestionsPublicCol(testId), questionId)),
    deleteDoc(doc(examQuestionsPrivateCol(testId), questionId)),
  ]);
}

export async function getAttempt(
  testId: string,
  uid: string,
): Promise<ExamAttempt | null> {
  const snap = await getDoc(examAttemptRef(testId, uid));
  if (!snap.exists()) return null;
  return { id: snap.id, ...(snap.data() as any) } as ExamAttempt;
}

export async function startAttempt(params: {
  testId: string;
  uid: string;
  batchId: string;
  studentRecordId?: string;
  participantName?: string;
  participantEmail?: string;
  isGuest?: boolean;
  questionIds: string[];
  hardEndAt?: string;
  /** Set only to replace an older attempt because a new live session has started. */
  liveSessionId?: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const answers: Record<string, number | null> = {};
  params.questionIds.forEach((id) => (answers[id] = null));

  if (params.studentRecordId) {
    // Asked of the server: students may not read other accounts' attempts when locked down.
    const check = httpsCallable<
      { testId: string; studentRecordId: string },
      { exists: boolean }
    >(functions, "hasOtherExamAttempt");
    try {
      const { data } = await check({
        testId: params.testId,
        studentRecordId: params.studentRecordId,
      });
      if (data.exists) {
        throw new Error("This student ID already has an attempt for this test.");
      }
    } catch (e: any) {
      // Preserve explicit duplicate-attempt errors.
      if (
        e instanceof Error &&
        e.message.includes("already has an attempt for this test")
      ) {
        throw e;
      }
      // Fallback ONLY if the Cloud Function isn't deployed yet on this Firebase project,
      // letting currently-deployed Firestore rules enforce read authorization cleanly.
      const code = String(e?.code || "");
      const msg = String(e?.message || "").toLowerCase();
      const maybeNotDeployed =
        code === "functions/not-found" ||
        code === "functions/unimplemented" ||
        code === "functions/internal" ||
        msg.includes("not found") ||
        msg.includes("cors") ||
        msg.includes("failed to fetch");
      if (!maybeNotDeployed) throw e;

      try {
        const snap = await getDocs(
          query(
            examAttemptsCol(params.testId),
            where("studentRecordId", "==", params.studentRecordId),
            limit(2),
          ),
        );
        if (snap.docs.some((d) => d.id !== params.uid)) {
          throw new Error(
            "This student ID already has an attempt for this test.",
          );
        }
      } catch (fallbackErr: any) {
        if (fallbackErr?.code === "permission-denied") {
          throw new Error(
            "Exam verification service is not deployed yet. Please ask your administrator to deploy Firebase Cloud Functions.",
          );
        }
        throw fallbackErr;
      }
    }
  }

  const attemptRef = examAttemptRef(params.testId, params.uid);
  const write = setDoc(
    attemptRef,
    {
      uid: params.uid,
      studentRecordId: params.studentRecordId || null,
      participantName: params.participantName?.trim() || null,
      participantEmail: params.participantEmail?.trim().toLowerCase() || null,
      isGuest: params.isGuest === true,
      testId: params.testId,
      batchId: params.batchId,
      startedAt: now,
      hardEndAt: params.hardEndAt || null,
      lastSavedAt: now,
      status: "in_progress",
      answers,
      // Persist the question order so a rejoin restores the exact same sequence
      // (critical when randomizeQuestionOrder is enabled).
      questionIds: params.questionIds,
      markedForReview: [],
      startedAtServer: serverTimestamp(),
      lastSavedAtServer: serverTimestamp(),
      ...(params.liveSessionId ? { liveSessionId: params.liveSessionId } : {}),
    } satisfies Omit<ExamAttempt, "id"> as any,
    // A restart replaces the old attempt, including its score.
    { merge: !params.liveSessionId },
  );
  try {
    await write;
  } catch (e) {
    // The rules refuse to reset a running attempt, which happens if this ran
    // twice. Resume that attempt instead of failing.
    if ((e as { code?: string })?.code !== "permission-denied") throw e;
    const existing = await getDoc(attemptRef);
    if (existing.data()?.status !== "in_progress") throw e;
  }
}

/**
 * Submits the signed-in student's attempt. The server scores it, because
 * students cannot read the answer keys.
 */
export async function submitExamAttemptOnServer(params: {
  testId: string;
  answers: Record<string, number | null>;
  /** Lets the server confirm an admin force-submit from a live session. */
  liveSessionId?: string;
}): Promise<{ score: number; maxScore: number; submittedAt: string | null }> {
  const call = httpsCallable<
    typeof params,
    { score: number; maxScore: number; submittedAt: string | null }
  >(functions, "submitExamAttempt");
  return (await call(params)).data;
}

export type AnswerKeyRelease = {
  /** null while the answers are withheld. */
  keys: ExamQuestionPrivate[] | null;
  reason: "never" | "test_open" | "not_submitted" | "error" | null;
};

/** Correct answers for the signed-in student's own attempt, if released. */
export async function getReleasedAnswerKeys(
  testId: string,
): Promise<AnswerKeyRelease> {
  try {
    const call = httpsCallable<
      { testId: string },
      {
        released: boolean;
        reason: AnswerKeyRelease["reason"];
        keys: ExamQuestionPrivate[];
      }
    >(functions, "getExamAnswerKeys");
    const { data } = await call({ testId });
    return { keys: data.released ? data.keys : null, reason: data.reason };
  } catch (e) {
    // Fallback when getExamAnswerKeys isn't deployed yet: respect the test's
    // release policy and defer enforcement to Firestore security rules.
    try {
      const test = await getExamTest(testId);
      if (!test) return { keys: null, reason: "error" };
      if (test.showAnswersAfter === "never") {
        return { keys: null, reason: "never" };
      }
      if (test.showAnswersAfter !== "immediate") {
        const closed =
          Boolean(test.manuallyClosedAt) ||
          (Boolean(test.endAt) && Date.now() >= Date.parse(test.endAt));
        if (!closed) {
          return { keys: null, reason: "test_open" };
        }
      }
      const keys = await listPrivateQuestions(testId);
      return {
        keys: keys.filter((k) => typeof k.correctIndex === "number"),
        reason: null,
      };
    } catch {
      console.error("Could not load answer keys", e);
      return { keys: null, reason: "error" };
    }
  }
}

export async function requestRejoinApproval(
  testId: string,
  uid: string,
): Promise<void> {
  await updateDoc(examAttemptRef(testId, uid), {
    rejoinRequestedAt: new Date().toISOString(),
    rejoinRequestedAtServer: serverTimestamp(),
  } as any);
}

export async function approveRejoinForAdmin(
  testId: string,
  uid: string,
): Promise<void> {
  await updateDoc(examAttemptRef(testId, uid), {
    rejoinApprovedAt: new Date().toISOString(),
    rejoinApprovedAtServer: serverTimestamp(),
  } as any);
}

export async function markRejoinApprovalUsed(
  testId: string,
  uid: string,
): Promise<void> {
  await updateDoc(examAttemptRef(testId, uid), {
    rejoinApprovalUsedAt: new Date().toISOString(),
    rejoinApprovalUsedAtServer: serverTimestamp(),
  } as any);
}

export async function saveAttemptProgress(params: {
  testId: string;
  uid: string;
  answers: Record<string, number | null>;
  markedForReview: string[];
}) {
  await setDoc(
    examAttemptRef(params.testId, params.uid),
    {
      answers: params.answers,
      markedForReview: params.markedForReview,
      lastSavedAt: new Date().toISOString(),
      lastSavedAtServer: serverTimestamp(),
    },
    { merge: true },
  );
}

export async function submitAttempt(params: {
  testId: string;
  uid: string;
  score: number;
  maxScore: number;
  correctCount?: number;
  wrongCount?: number;
  unansweredCount?: number;
  partResults?: Record<string, ExamAttemptPartResult>;
}) {
  const updateData: Record<string, any> = {
    status: "submitted",
    submittedAt: new Date().toISOString(),
    submittedAtServer: serverTimestamp(),
    score: params.score,
    maxScore: params.maxScore,
  };
  if (params.correctCount != null)
    updateData.correctCount = params.correctCount;
  if (params.wrongCount != null) updateData.wrongCount = params.wrongCount;
  if (params.unansweredCount != null)
    updateData.unansweredCount = params.unansweredCount;
  if (params.partResults) updateData.partResults = params.partResults;

  await updateDoc(examAttemptRef(params.testId, params.uid), updateData as any);
}

export async function listAttemptsForAdmin(
  testId: string,
): Promise<ExamAttempt[]> {
  const snap = await getDocs(
    query(examAttemptsCol(testId), orderBy("startedAt", "desc"), limit(2000)),
  );
  return snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as any),
  })) as ExamAttempt[];
}

export async function deleteAttemptsForAdmin(testId: string): Promise<number> {
  let deleted = 0;

  while (true) {
    const snap = await getDocs(query(examAttemptsCol(testId), limit(500)));
    if (snap.empty) return deleted;

    const batch = writeBatch(db);
    snap.docs.forEach((attemptDoc) => {
      batch.delete(attemptDoc.ref);
    });
    await batch.commit();
    deleted += snap.size;
  }
}

/**
 * Admin-triggered force submit: reads the student's current saved answers, calculates the score
 * against private keys, then marks the attempt as submitted. Safe to call on any in-progress attempt.
 */
export async function forceSubmitAttemptForAdmin(params: {
  testId: string;
  uid: string;
  negativeMarkPerWrong?: number;
}): Promise<{
  score: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  partResults?: Record<string, ExamAttemptPartResult>;
}> {
  const [attempt, test, questions, keys] = await Promise.all([
    getAttempt(params.testId, params.uid),
    getExamTest(params.testId),
    listPublicQuestions(params.testId),
    listPrivateQuestions(params.testId),
  ]);
  if (!attempt) throw new Error("No attempt found for this student");
  if (attempt.status === "submitted")
    throw new Error("Attempt is already submitted");

  const keyById = new Map(keys.map((k) => [k.id, k.correctIndex]));
  const result = computeAttemptScore({
    questions,
    correctIndexById: keyById,
    answers: attempt.answers ?? {},
    negativeMarkPerWrong: params.negativeMarkPerWrong,
    parts: test?.partsMode === "multi" ? test.parts : undefined,
  });

  await submitAttempt({
    testId: params.testId,
    uid: params.uid,
    ...result,
  });
  return result;
}

/** Loads every test and its attempts (one Firestore read per test for attempts). */
export async function listAllTestsWithAttemptsForAdmin(): Promise<
  { test: ExamTest; attempts: ExamAttempt[] }[]
> {
  const tests = await listExamTestsForAdmin();
  const pairs = await Promise.all(
    tests.map(async (test) => ({
      test,
      attempts: await listAttemptsForAdmin(test.id),
    })),
  );
  return pairs;
}

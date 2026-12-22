/**
 * Everything a student needs that depends on the answer keys. Students cannot
 * read `questionsPrivate`, so scoring and answer review go through here.
 */
import * as admin from "firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { computeAttemptScore, type ScoringQuestion } from "./scoring";

/** Allows for small differences between the browser timer and the server clock. */
const EARLY_SUBMIT_TOLERANCE_MS = 30_000;
/** How long after time-up answers are still accepted (slow connections). Matches firestore.rules. */
const LATE_ANSWER_GRACE_MS = 10 * 60_000;

type Data = Record<string, any>;

function requireCall(request: { auth?: { uid: string }; data?: any }) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Login required");
  const testId = request.data?.testId;
  if (typeof testId !== "string" || !testId || testId.includes("/")) {
    throw new HttpsError("invalid-argument", "testId required");
  }
  return { uid, testId };
}

function startedAtMs(attempt: Data): number {
  return attempt.startedAtServer?.toMillis?.() ?? Date.parse(attempt.startedAt);
}

/** True only when staff force-submitted this student in a running live session of this test. */
async function wasForceSubmitted(
  db: admin.firestore.Firestore,
  testId: string,
  uid: string,
  sessionId: unknown,
): Promise<boolean> {
  if (typeof sessionId !== "string" || !sessionId || sessionId.includes("/")) return false;
  const sessionRef = db.collection("liveTestSessions").doc(sessionId);
  const [session, presence] = await Promise.all([
    sessionRef.get(),
    sessionRef.collection("presence").doc(uid).get(),
  ]);
  return (
    session.data()?.testId === testId &&
    session.data()?.status === "active" &&
    presence.data()?.forceSubmittedByAdmin === true
  );
}

/** Keeps only answers that point at a real option of a real question. */
function cleanAnswers(
  raw: unknown,
  optionCountById: Map<string, number>,
): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, value] of Object.entries(raw as Data)) {
    const options = optionCountById.get(id);
    if (options == null) continue;
    if (value === null) out[id] = null;
    else if (Number.isInteger(value) && value >= 0 && value < options) out[id] = value;
  }
  return out;
}

export const submitExamAttempt = onCall(
  { cors: true, invoker: "public" },
  async (request) => {
    const { uid, testId } = requireCall(request);
    const db = admin.firestore();
    const testRef = db.collection("examTests").doc(testId);
    const attemptRef = testRef.collection("attempts").doc(uid);
    const forced = await wasForceSubmitted(db, testId, uid, request.data?.liveSessionId);

    return db.runTransaction(async (tx) => {
      const [testSnap, attemptSnap] = await Promise.all([tx.get(testRef), tx.get(attemptRef)]);
      const test = testSnap.data();
      const attempt = attemptSnap.data();
      if (!test) throw new HttpsError("not-found", "Exam not found");
      if (!attempt) throw new HttpsError("failed-precondition", "Attempt not started");

      // Repeat calls return the stored result and never rescore.
      if (attempt.status === "submitted") {
        return {
          score: attempt.score ?? 0,
          maxScore: attempt.maxScore ?? test.totalMarks ?? 0,
          submittedAt: attempt.submittedAt ?? null,
        };
      }

      const deadline = startedAtMs(attempt) + (Number(test.durationMinutes) || 0) * 60_000;
      if (!Number.isFinite(deadline)) {
        throw new HttpsError("failed-precondition", "Attempt has no valid start time");
      }
      const now = Date.now();
      if (!forced && now < deadline - EARLY_SUBMIT_TOLERANCE_MS) {
        throw new HttpsError(
          "failed-precondition",
          "Exam is still running; cannot submit before timer ends",
        );
      }

      const [publicSnap, privateSnap] = await Promise.all([
        tx.get(testRef.collection("questionsPublic")),
        tx.get(testRef.collection("questionsPrivate")),
      ]);
      if (publicSnap.empty) {
        throw new HttpsError("failed-precondition", "This exam has no questions");
      }
      const questions: ScoringQuestion[] = publicSnap.docs.map((d) => ({
        id: d.id,
        marks: Number(d.data().marks) || 0,
        partId: d.data().partId,
      }));
      const optionCountById = new Map<string, number>(
        publicSnap.docs.map((d) => [d.id, (d.data().options || []).length]),
      );
      const correctIndexById = new Map<string, number>();
      for (const d of privateSnap.docs) {
        const correct = d.data().correctIndex;
        if (typeof correct === "number") correctIndexById.set(d.id, correct);
      }

      // After the grace period only the answers already saved in time count.
      const answers = {
        ...(attempt.answers || {}),
        ...(now <= deadline + LATE_ANSWER_GRACE_MS
          ? cleanAnswers(request.data?.answers, optionCountById)
          : {}),
      };

      const result = computeAttemptScore({
        questions,
        correctIndexById,
        answers,
        negativeMarkPerWrong: Number(test.negativeMarkPerWrong) || 0,
        parts: test.partsMode === "multi" ? test.parts : undefined,
      });
      const { partResults, ...totals } = result;
      const submittedAt = new Date(now).toISOString();

      tx.update(attemptRef, {
        ...totals,
        ...(partResults ? { partResults } : {}),
        answers,
        status: "submitted",
        submittedAt,
        submittedAtServer: FieldValue.serverTimestamp(),
      });
      return { score: result.score, maxScore: result.maxScore, submittedAt };
    });
  },
);

/**
 * Whether another sign-in already has an attempt for this student record. Portal
 * students sign in anonymously, so one person can hold several uids.
 */
export const hasOtherExamAttempt = onCall(
  { cors: true, invoker: "public" },
  async (request) => {
    const { uid, testId } = requireCall(request);
    const studentRecordId = request.data?.studentRecordId;
    if (typeof studentRecordId !== "string" || !studentRecordId) {
      throw new HttpsError("invalid-argument", "studentRecordId required");
    }
    const found = await admin
      .firestore()
      .collection("examTests")
      .doc(testId)
      .collection("attempts")
      .where("studentRecordId", "==", studentRecordId)
      .limit(2)
      .get();
    return { exists: found.docs.some((d) => d.id !== uid) };
  },
);

/**
 * Correct answers for the caller's own submitted attempt, once the test allows it.
 * "after_end" (the default) means: the end time has passed or an admin closed the
 * test, and no live session of the test is running.
 */
export const getExamAnswerKeys = onCall(
  { cors: true, invoker: "public" },
  async (request) => {
    const { uid, testId } = requireCall(request);
    const db = admin.firestore();
    const testRef = db.collection("examTests").doc(testId);
    const [testSnap, attemptSnap] = await Promise.all([
      testRef.get(),
      testRef.collection("attempts").doc(uid).get(),
    ]);
    const test = testSnap.data();
    if (!test) throw new HttpsError("not-found", "Exam not found");

    const withheld = (reason: "not_submitted" | "never" | "test_open") => ({
      released: false as const,
      reason,
      keys: [],
    });
    if (attemptSnap.data()?.status !== "submitted") return withheld("not_submitted");
    if (test.showAnswersAfter === "never") return withheld("never");

    if (test.showAnswersAfter !== "immediate") {
      const closed = Boolean(test.manuallyClosedAt) || Date.now() >= Date.parse(test.endAt);
      if (!closed) return withheld("test_open");
      const live = await db
        .collection("liveTestSessions")
        .where("testId", "==", testId)
        .where("status", "==", "active")
        .limit(1)
        .get();
      if (!live.empty) return withheld("test_open");
    }

    const keys = await testRef.collection("questionsPrivate").get();
    return {
      released: true as const,
      reason: null,
      keys: keys.docs
        .filter((d) => typeof d.data().correctIndex === "number")
        .map((d) => ({
          id: d.id,
          correctIndex: d.data().correctIndex as number,
          // Optional "Add Explanation" text; only released together with the answer keys.
          ...(typeof d.data().explanation === "string" && d.data().explanation
            ? { explanation: d.data().explanation as string }
            : {}),
        })),
    };
  },
);

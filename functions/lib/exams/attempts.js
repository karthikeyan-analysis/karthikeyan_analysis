"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.getExamAnswerKeys = exports.hasOtherExamAttempt = exports.submitExamAttempt = void 0;
/**
 * Everything a student needs that depends on the answer keys. Students cannot
 * read `questionsPrivate`, so scoring and answer review go through here.
 */
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const scoring_1 = require("./scoring");
/** Allows for small differences between the browser timer and the server clock. */
const EARLY_SUBMIT_TOLERANCE_MS = 30000;
/** How long after time-up answers are still accepted (slow connections). Matches firestore.rules. */
const LATE_ANSWER_GRACE_MS = 10 * 60000;
function requireCall(request) {
    const uid = request.auth?.uid;
    if (!uid)
        throw new https_1.HttpsError("unauthenticated", "Login required");
    const testId = request.data?.testId;
    if (typeof testId !== "string" || !testId || testId.includes("/")) {
        throw new https_1.HttpsError("invalid-argument", "testId required");
    }
    return { uid, testId };
}
function startedAtMs(attempt) {
    return attempt.startedAtServer?.toMillis?.() ?? Date.parse(attempt.startedAt);
}
/** True only when staff force-submitted this student in a running live session of this test. */
async function wasForceSubmitted(db, testId, uid, sessionId) {
    if (typeof sessionId !== "string" || !sessionId || sessionId.includes("/"))
        return false;
    const sessionRef = db.collection("liveTestSessions").doc(sessionId);
    const [session, presence] = await Promise.all([
        sessionRef.get(),
        sessionRef.collection("presence").doc(uid).get(),
    ]);
    return (session.data()?.testId === testId &&
        session.data()?.status === "active" &&
        presence.data()?.forceSubmittedByAdmin === true);
}
/** Keeps only answers that point at a real option of a real question. */
function cleanAnswers(raw, optionCountById) {
    const out = {};
    if (!raw || typeof raw !== "object")
        return out;
    for (const [id, value] of Object.entries(raw)) {
        const options = optionCountById.get(id);
        if (options == null)
            continue;
        if (value === null)
            out[id] = null;
        else if (Number.isInteger(value) && value >= 0 && value < options)
            out[id] = value;
    }
    return out;
}
exports.submitExamAttempt = (0, https_1.onCall)({ cors: true, invoker: "public" }, async (request) => {
    const { uid, testId } = requireCall(request);
    const db = admin.firestore();
    const testRef = db.collection("examTests").doc(testId);
    const attemptRef = testRef.collection("attempts").doc(uid);
    const forced = await wasForceSubmitted(db, testId, uid, request.data?.liveSessionId);
    return db.runTransaction(async (tx) => {
        const [testSnap, attemptSnap] = await Promise.all([tx.get(testRef), tx.get(attemptRef)]);
        const test = testSnap.data();
        const attempt = attemptSnap.data();
        if (!test)
            throw new https_1.HttpsError("not-found", "Exam not found");
        if (!attempt)
            throw new https_1.HttpsError("failed-precondition", "Attempt not started");
        // Repeat calls return the stored result and never rescore.
        if (attempt.status === "submitted") {
            return {
                score: attempt.score ?? 0,
                maxScore: attempt.maxScore ?? test.totalMarks ?? 0,
                submittedAt: attempt.submittedAt ?? null,
            };
        }
        const deadline = startedAtMs(attempt) + (Number(test.durationMinutes) || 0) * 60000;
        if (!Number.isFinite(deadline)) {
            throw new https_1.HttpsError("failed-precondition", "Attempt has no valid start time");
        }
        const now = Date.now();
        if (!forced && now < deadline - EARLY_SUBMIT_TOLERANCE_MS) {
            throw new https_1.HttpsError("failed-precondition", "Exam is still running; cannot submit before timer ends");
        }
        const [publicSnap, privateSnap] = await Promise.all([
            tx.get(testRef.collection("questionsPublic")),
            tx.get(testRef.collection("questionsPrivate")),
        ]);
        if (publicSnap.empty) {
            throw new https_1.HttpsError("failed-precondition", "This exam has no questions");
        }
        const questions = publicSnap.docs.map((d) => ({
            id: d.id,
            marks: Number(d.data().marks) || 0,
            partId: d.data().partId,
        }));
        const optionCountById = new Map(publicSnap.docs.map((d) => [d.id, (d.data().options || []).length]));
        const correctIndexById = new Map();
        for (const d of privateSnap.docs) {
            const correct = d.data().correctIndex;
            if (typeof correct === "number")
                correctIndexById.set(d.id, correct);
        }
        // After the grace period only the answers already saved in time count.
        const answers = {
            ...(attempt.answers || {}),
            ...(now <= deadline + LATE_ANSWER_GRACE_MS
                ? cleanAnswers(request.data?.answers, optionCountById)
                : {}),
        };
        const result = (0, scoring_1.computeAttemptScore)({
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
            submittedAtServer: firestore_1.FieldValue.serverTimestamp(),
        });
        return { score: result.score, maxScore: result.maxScore, submittedAt };
    });
});
/**
 * Whether another sign-in already has an attempt for this student record. Portal
 * students sign in anonymously, so one person can hold several uids.
 */
exports.hasOtherExamAttempt = (0, https_1.onCall)({ cors: true, invoker: "public" }, async (request) => {
    const { uid, testId } = requireCall(request);
    const studentRecordId = request.data?.studentRecordId;
    if (typeof studentRecordId !== "string" || !studentRecordId) {
        throw new https_1.HttpsError("invalid-argument", "studentRecordId required");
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
});
/**
 * Correct answers for the caller's own submitted attempt, once the test allows it.
 * "after_end" (the default) means: the end time has passed or an admin closed the
 * test, and no live session of the test is running.
 */
exports.getExamAnswerKeys = (0, https_1.onCall)({ cors: true, invoker: "public" }, async (request) => {
    const { uid, testId } = requireCall(request);
    const db = admin.firestore();
    const testRef = db.collection("examTests").doc(testId);
    const [testSnap, attemptSnap] = await Promise.all([
        testRef.get(),
        testRef.collection("attempts").doc(uid).get(),
    ]);
    const test = testSnap.data();
    if (!test)
        throw new https_1.HttpsError("not-found", "Exam not found");
    const withheld = (reason) => ({
        released: false,
        reason,
        keys: [],
    });
    if (attemptSnap.data()?.status !== "submitted")
        return withheld("not_submitted");
    if (test.showAnswersAfter === "never")
        return withheld("never");
    if (test.showAnswersAfter !== "immediate") {
        const closed = Boolean(test.manuallyClosedAt) || Date.now() >= Date.parse(test.endAt);
        if (!closed)
            return withheld("test_open");
        const live = await db
            .collection("liveTestSessions")
            .where("testId", "==", testId)
            .where("status", "==", "active")
            .limit(1)
            .get();
        if (!live.empty)
            return withheld("test_open");
    }
    const keys = await testRef.collection("questionsPrivate").get();
    return {
        released: true,
        reason: null,
        keys: keys.docs
            .filter((d) => typeof d.data().correctIndex === "number")
            .map((d) => ({
            id: d.id,
            correctIndex: d.data().correctIndex,
            // Optional "Add Explanation" text; only released together with the answer keys.
            ...(typeof d.data().explanation === "string" && d.data().explanation
                ? { explanation: d.data().explanation }
                : {}),
        })),
    };
});

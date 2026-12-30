import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { verifyPassword } from "./auth/passwordHash";

admin.initializeApp();

export { realtimeProxy } from "./liveClasses/realtimeProxy";
export { getRecordingUploadUrl } from "./liveClasses/getRecordingUploadUrl";
export { getRecordingPlaybackUrl } from "./liveClasses/getRecordingPlaybackUrl";
export { createCoHost, deleteCoHost, resetCoHostPassword } from "./liveClasses/coHostAccounts";
export { createMentor, setMentorActive, resetMentorPassword } from "./mentors/mentorAccounts";
export {
  submitExamAttempt,
  getExamAnswerKeys,
  hasOtherExamAttempt,
} from "./exams/attempts";
export { aiQuestionAssistant } from "./ai/questionAssistant";
export {
  createEnrollmentInvite,
  validateEnrollmentLink,
  checkUsernameAvailable,
  submitEnrollmentApplication,
  approveEnrollmentApplication,
  rejectEnrollmentApplication,
  setStudentPortalCredentials,
} from "./enrollment/enrollment";

/**
 * studentPortalLogin — username + password sign-in for students (web & Android).
 *
 * Accepts { username, password }.
 * Looks up student in `students` (or pending/rejected application in `enrollmentForms`),
 * verifies scrypt password hash (with legacy plaintext fallback until migration runs),
 * enforces approval status (pending restricted, rejected blocked, approved enabled),
 * and mints a custom Firebase Auth token with uid = `portal_${studentDoc.id}`.
 */
export const studentPortalLogin = onCall(
  { cors: true, invoker: "public" },
  async (request) => {
    const rawInput = ((request.data?.username as string) || "").trim();
    const username = rawInput.toLowerCase();
    const password = ((request.data?.password as string) || "").trim();

    if (!rawInput || !password) {
      throw new HttpsError("invalid-argument", "Username and password are required.");
    }

    const db = admin.firestore();

    // 1. Try finding student by portalUsername
    let snap = await db
      .collection("students")
      .where("portalUsername", "==", username)
      .limit(1)
      .get();

    // 2. Fallback: email
    if (snap.empty) {
      snap = await db
        .collection("students")
        .where("email", "==", username)
        .limit(1)
        .get();
    }

    // 3. Fallback: studentId
    if (snap.empty) {
      snap = await db
        .collection("students")
        .where("studentId", "==", rawInput)
        .limit(1)
        .get();
    }

    if (snap.empty) {
      // Check enrollmentForms for pending/rejected (or approved-by-email) application.
      let enrollSnap = await db
        .collection("enrollmentForms")
        .where("portalUsername", "==", username)
        .limit(5)
        .get();

      if (enrollSnap.empty) {
        enrollSnap = await db
          .collection("enrollmentForms")
          .where("submittedBy", "==", username)
          .limit(5)
          .get();
      }

      if (!enrollSnap.empty) {
        const matched = enrollSnap.docs.find((d) => {
          const data = d.data();
          return verifyPassword(
            password,
            data.portalPasswordHash as string | undefined,
            data.portalPassword as string | undefined,
          );
        });

        if (matched) {
          const enrollData = matched.data();
          const formEmail = String(
            enrollData.personalDetails?.email || enrollData.submittedBy || "",
          )
            .trim()
            .toLowerCase();

          // If an approved student exists under the same email, log into it.
          if (formEmail) {
            const linked = await db
              .collection("students")
              .where("email", "==", formEmail)
              .limit(1)
              .get();
            if (!linked.empty) {
              const linkedDoc = linked.docs[0];
              const linkedData = linkedDoc.data();
              if (linkedData.approvalStatus === "rejected") {
                throw new HttpsError(
                  "permission-denied",
                  "Your enrollment application was rejected. Please contact the administrator.",
                );
              }
              if (linkedData.approvalStatus === "pending" || linkedData.status === "pending_approval") {
                throw new HttpsError(
                  "permission-denied",
                  "Your enrollment is pending admin approval. Once approved by the administrator, your student account will be activated.",
                );
              }
              if (linkedData.status === "inactive") {
                throw new HttpsError(
                  "permission-denied",
                  "Your account is inactive. Contact your admin.",
                );
              }
              return await mintStudentToken(db, linkedDoc.id, linkedData);
            }
          }

          if (enrollData.approvalStatus === "rejected" || enrollData.status === "rejected") {
            throw new HttpsError(
              "permission-denied",
              "Your enrollment application was rejected. Please contact the administrator.",
            );
          }
          if (enrollData.approvalStatus === "approved" || enrollData.status === "approved") {
            throw new HttpsError(
              "failed-precondition",
              "Your enrollment was approved, but no student account exists for it. Please contact the administrator.",
            );
          }
          throw new HttpsError(
            "permission-denied",
            "Your enrollment is pending admin approval. Once approved by the administrator, your student account will be activated.",
          );
        }
      }

      throw new HttpsError("unauthenticated", "Invalid username or password.");
    }

    const studentDoc = snap.docs[0];
    const studentData = studentDoc.data() as {
      portalPasswordHash?: string;
      portalPassword?: string;
      status?: string;
      approvalStatus?: string;
      name?: string;
      email?: string;
      portalUsername?: string;
    };

    const ok = verifyPassword(
      password,
      studentData.portalPasswordHash,
      studentData.portalPassword,
    );
    if (!ok) {
      throw new HttpsError("unauthenticated", "Invalid username or password.");
    }

    // Check approval / active status AFTER password check to avoid leaking account state
    if (studentData.approvalStatus === "rejected") {
      throw new HttpsError(
        "permission-denied",
        "Your enrollment application was rejected. Please contact the administrator.",
      );
    }
    if (
      studentData.approvalStatus === "pending" ||
      studentData.status === "pending_approval"
    ) {
      throw new HttpsError(
        "permission-denied",
        "Your enrollment is pending admin approval. Once approved by the administrator, your student account will be activated.",
      );
    }
    if (studentData.status === "inactive") {
      throw new HttpsError(
        "permission-denied",
        "Your account is inactive. Contact your admin.",
      );
    }

    return await mintStudentToken(db, studentDoc.id, studentData);
  },
);

async function mintStudentToken(
  db: admin.firestore.Firestore,
  studentDocId: string,
  studentData: FirebaseFirestore.DocumentData,
) {
  const customUid = `portal_${studentDocId}`;
  const customToken = await admin.auth().createCustomToken(customUid, {
    studentRecordId: studentDocId,
    role: "student",
  });

  await db.collection("users").doc(customUid).set(
    {
      role: "student",
      name: studentData.name || "",
      email: (studentData.email as string | undefined) || "",
      studentRecordId: studentDocId,
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  );

  return {
    customToken,
    studentRecordId: studentDocId,
  };
}

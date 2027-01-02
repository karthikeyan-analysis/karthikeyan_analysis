import * as admin from "firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { verifyPassword } from "./auth/passwordHash";
import { findOneTimeLogin, redeemOneTimeLogin, resumeDeviceLogin } from "./auth/deviceLogin";
import {
  evaluateIpPolicy,
  extractClientIp,
  ipMatchesRule,
  recordStudentIpEvent,
  type StudentSecurityPolicy,
  writeSecurityAuditLog,
} from "./security/ipUtils";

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
export {
  manageAccessSecurity,
  verifyStudentAccess,
} from "./security/accessControl";

/**
 * studentPortalLogin — username + password sign-in for students (web & Android).
 *
 * Supports:
 *   0. One-time logins from the admin, which register the student's phone or
 *      computer, and `resume` for a device registered that way.
 *   1. Individual approved student accounts (scrypt hash + legacy plaintext fallback)
 *      with server-side IP-based blocking / allowlisting and IP history recording.
 *   2. Pending / rejected enrollment applications (restricted / blocked with clear message).
 *   3. Temporary shared batch credentials (each login mints a UNIQUE Auth UID `temp_<sessionId>`
 *      scoped to that batch; revoking blocks new logins immediately and can optionally
 *      force-logout existing sessions).
 */
export const studentPortalLogin = onCall(
  { cors: true, invoker: "public" },
  async (request) => {
    const rawInput = ((request.data?.username as string) || "").trim();
    const username = rawInput.toLowerCase();
    const password = ((request.data?.password as string) || "").trim();
    const clientIp = extractClientIp(request.rawRequest as any);
    const userAgent = String(request.rawRequest?.headers?.["user-agent"] || "").slice(0, 200);

    const db = admin.firestore();

    if (request.data?.resume) {
      return await resumeDeviceLogin(db, request.data.resume, clientIp);
    }

    if (!rawInput || !password) {
      throw new HttpsError("invalid-argument", "Username and password are required.");
    }

    const oneTime = await findOneTimeLogin(db, username);
    if (oneTime) {
      return await redeemOneTimeLogin(db, oneTime, password, request.data?.device, clientIp);
    }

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
      // 4. Check temporary shared batch credentials
      const tempCredSnap = await db
        .collection("tempBatchCredentials")
        .where("username", "==", username)
        .limit(1)
        .get();

      if (!tempCredSnap.empty) {
        return await handleTempBatchLogin(db, tempCredSnap.docs[0], password, clientIp, userAgent);
      }

      // 5. Check enrollmentForms for pending/rejected (or approved-by-email) application.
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
              await enforceStudentIp(db, linkedDoc.id, clientIp, "login");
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

    // Check per-student IP policy & record login IP
    await enforceStudentIp(db, studentDoc.id, clientIp, "login");

    return await mintStudentToken(db, studentDoc.id, studentData);
  },
);

async function enforceStudentIp(
  db: FirebaseFirestore.Firestore,
  studentDocId: string,
  clientIp: string,
  source: "login" | "google" | "session",
): Promise<void> {
  const secSnap = await db.collection("studentSecurity").doc(studentDocId).get();
  const policy = secSnap.exists ? (secSnap.data() as StudentSecurityPolicy) : null;

  // "login" is the password path. It is off once a student has moved to one-time
  // logins, so an old password that was passed around stops working.
  if (source === "login" && secSnap.data()?.passwordLoginDisabled === true) {
    throw new HttpsError(
      "permission-denied",
      "Password sign-in is switched off for your account. Use your registered device, or ask your admin for a one-time login.",
    );
  }

  if (clientIp) {
    await recordStudentIpEvent(db, studentDocId, clientIp, source).catch(() => {});
  }

  const check = evaluateIpPolicy(clientIp, policy);
  if (!check.allowed) {
    await writeSecurityAuditLog(db, {
      type: "ip_login_denied",
      studentDocId,
      ip: clientIp,
      source,
      reason: check.reason,
      matchedRule: check.matchedRule || "",
    });
    throw new HttpsError("permission-denied", check.message || "Access from your IP address is blocked.");
  }
}

async function handleTempBatchLogin(
  db: FirebaseFirestore.Firestore,
  credDoc: FirebaseFirestore.QueryDocumentSnapshot,
  password: string,
  clientIp: string,
  userAgent: string,
) {
  const credData = credDoc.data();
  const passwordOk = verifyPassword(password, credData.passwordHash as string | undefined);
  if (!passwordOk) {
    throw new HttpsError("unauthenticated", "Invalid username or password.");
  }

  // Enforce credential-level IP blocklist
  const blockedIps: string[] = Array.isArray(credData.blockedIps) ? credData.blockedIps : [];
  if (clientIp && blockedIps.some((rule) => ipMatchesRule(clientIp, rule))) {
    await writeSecurityAuditLog(db, {
      type: "temp_login_denied",
      reason: "blocked_ip",
      credentialId: credDoc.id,
      username: String(credData.username || ""),
      ip: clientIp,
    });
    throw new HttpsError(
      "permission-denied",
      "Access from your IP address is blocked by the administrator.",
    );
  }

  const credRef = credDoc.ref;
  const sessionRef = db.collection("tempBatchSessions").doc();
  const customUid = `temp_${sessionRef.id}`;
  const nowIso = new Date().toISOString();

  const txResult = await db.runTransaction(async (tx) => {
    const freshSnap = await tx.get(credRef);
    if (!freshSnap.exists) {
      throw new HttpsError("unauthenticated", "Invalid username or password.");
    }
    const fresh = freshSnap.data() || {};

    if (fresh.status === "revoked") {
      throw new HttpsError(
        "permission-denied",
        "These temporary credentials have been revoked by the administrator. Please request new credentials.",
      );
    }

    const expiresAtMs = Number(fresh.expiresAtMs || 0);
    if (expiresAtMs > 0 && Date.now() > expiresAtMs) {
      throw new HttpsError(
        "deadline-exceeded",
        "These temporary credentials have expired. Please request new credentials from your administrator.",
      );
    }

    const maxLogins = Number(fresh.maxLogins || 0);
    const loginCount = Number(fresh.loginCount || 0);
    if (maxLogins > 0 && loginCount >= maxLogins) {
      throw new HttpsError(
        "resource-exhausted",
        "Maximum login limit reached for these temporary credentials. Please contact your administrator.",
      );
    }

    const nextCount = loginCount + 1;
    const batchId = String(fresh.batchId || "");
    const batchName = String(fresh.batchName || batchId);
    const batchSlug = batchName.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 5) || "BATCH";
    const displayName = `Student #${nextCount}`;
    const studentId = `TMP-${batchSlug}-${String(nextCount).padStart(2, "0")}`;

    tx.update(credRef, {
      loginCount: FieldValue.increment(1),
      lastUsedAtIso: nowIso,
    });

    tx.set(sessionRef, {
      id: sessionRef.id,
      credentialId: credDoc.id,
      batchId,
      batchName,
      uid: customUid,
      displayName,
      studentId,
      loginIp: clientIp,
      lastIp: clientIp,
      userAgent,
      status: "active",
      createdAtMs: Date.now(),
      createdAtIso: nowIso,
      lastSeenAtIso: nowIso,
    });

    return { batchId, batchName, displayName, studentId };
  });

  const customToken = await admin.auth().createCustomToken(customUid, {
    role: "student",
    isTempBatchUser: true,
    tempBatchId: txResult.batchId,
    tempCredentialId: credDoc.id,
    tempSessionId: sessionRef.id,
  });

  await db.collection("users").doc(customUid).set(
    {
      role: "student",
      name: txResult.displayName,
      email: "",
      studentId: txResult.studentId,
      batchId: txResult.batchId,
      batchIds: [txResult.batchId],
      isTempBatchUser: true,
      tempBatchId: txResult.batchId,
      tempCredentialId: credDoc.id,
      tempSessionId: sessionRef.id,
      isGuestExamParticipant: false,
      updatedAt: nowIso,
    },
    { merge: true },
  );

  await writeSecurityAuditLog(db, {
    type: "temp_login_success",
    credentialId: credDoc.id,
    sessionId: sessionRef.id,
    username: String(credData.username || ""),
    batchId: txResult.batchId,
    ip: clientIp,
  });

  return {
    customToken,
    sessionType: "temp" as const,
    tempSessionId: sessionRef.id,
    tempBatchId: txResult.batchId,
    tempCredentialId: credDoc.id,
    displayName: txResult.displayName,
    studentId: txResult.studentId,
  };
}

async function mintStudentToken(
  db: FirebaseFirestore.Firestore,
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
    sessionType: "student" as const,
    studentRecordId: studentDocId,
  };
}

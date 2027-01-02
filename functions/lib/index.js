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
exports.studentPortalLogin = exports.verifyStudentAccess = exports.manageAccessSecurity = exports.setStudentPortalCredentials = exports.rejectEnrollmentApplication = exports.approveEnrollmentApplication = exports.submitEnrollmentApplication = exports.checkUsernameAvailable = exports.validateEnrollmentLink = exports.createEnrollmentInvite = exports.aiQuestionAssistant = exports.hasOtherExamAttempt = exports.getExamAnswerKeys = exports.submitExamAttempt = exports.resetMentorPassword = exports.setMentorActive = exports.createMentor = exports.resetCoHostPassword = exports.deleteCoHost = exports.createCoHost = exports.getRecordingPlaybackUrl = exports.getRecordingUploadUrl = exports.realtimeProxy = void 0;
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const passwordHash_1 = require("./auth/passwordHash");
const deviceLogin_1 = require("./auth/deviceLogin");
const ipUtils_1 = require("./security/ipUtils");
admin.initializeApp();
var realtimeProxy_1 = require("./liveClasses/realtimeProxy");
Object.defineProperty(exports, "realtimeProxy", { enumerable: true, get: function () { return realtimeProxy_1.realtimeProxy; } });
var getRecordingUploadUrl_1 = require("./liveClasses/getRecordingUploadUrl");
Object.defineProperty(exports, "getRecordingUploadUrl", { enumerable: true, get: function () { return getRecordingUploadUrl_1.getRecordingUploadUrl; } });
var getRecordingPlaybackUrl_1 = require("./liveClasses/getRecordingPlaybackUrl");
Object.defineProperty(exports, "getRecordingPlaybackUrl", { enumerable: true, get: function () { return getRecordingPlaybackUrl_1.getRecordingPlaybackUrl; } });
var coHostAccounts_1 = require("./liveClasses/coHostAccounts");
Object.defineProperty(exports, "createCoHost", { enumerable: true, get: function () { return coHostAccounts_1.createCoHost; } });
Object.defineProperty(exports, "deleteCoHost", { enumerable: true, get: function () { return coHostAccounts_1.deleteCoHost; } });
Object.defineProperty(exports, "resetCoHostPassword", { enumerable: true, get: function () { return coHostAccounts_1.resetCoHostPassword; } });
var mentorAccounts_1 = require("./mentors/mentorAccounts");
Object.defineProperty(exports, "createMentor", { enumerable: true, get: function () { return mentorAccounts_1.createMentor; } });
Object.defineProperty(exports, "setMentorActive", { enumerable: true, get: function () { return mentorAccounts_1.setMentorActive; } });
Object.defineProperty(exports, "resetMentorPassword", { enumerable: true, get: function () { return mentorAccounts_1.resetMentorPassword; } });
var attempts_1 = require("./exams/attempts");
Object.defineProperty(exports, "submitExamAttempt", { enumerable: true, get: function () { return attempts_1.submitExamAttempt; } });
Object.defineProperty(exports, "getExamAnswerKeys", { enumerable: true, get: function () { return attempts_1.getExamAnswerKeys; } });
Object.defineProperty(exports, "hasOtherExamAttempt", { enumerable: true, get: function () { return attempts_1.hasOtherExamAttempt; } });
var questionAssistant_1 = require("./ai/questionAssistant");
Object.defineProperty(exports, "aiQuestionAssistant", { enumerable: true, get: function () { return questionAssistant_1.aiQuestionAssistant; } });
var enrollment_1 = require("./enrollment/enrollment");
Object.defineProperty(exports, "createEnrollmentInvite", { enumerable: true, get: function () { return enrollment_1.createEnrollmentInvite; } });
Object.defineProperty(exports, "validateEnrollmentLink", { enumerable: true, get: function () { return enrollment_1.validateEnrollmentLink; } });
Object.defineProperty(exports, "checkUsernameAvailable", { enumerable: true, get: function () { return enrollment_1.checkUsernameAvailable; } });
Object.defineProperty(exports, "submitEnrollmentApplication", { enumerable: true, get: function () { return enrollment_1.submitEnrollmentApplication; } });
Object.defineProperty(exports, "approveEnrollmentApplication", { enumerable: true, get: function () { return enrollment_1.approveEnrollmentApplication; } });
Object.defineProperty(exports, "rejectEnrollmentApplication", { enumerable: true, get: function () { return enrollment_1.rejectEnrollmentApplication; } });
Object.defineProperty(exports, "setStudentPortalCredentials", { enumerable: true, get: function () { return enrollment_1.setStudentPortalCredentials; } });
var accessControl_1 = require("./security/accessControl");
Object.defineProperty(exports, "manageAccessSecurity", { enumerable: true, get: function () { return accessControl_1.manageAccessSecurity; } });
Object.defineProperty(exports, "verifyStudentAccess", { enumerable: true, get: function () { return accessControl_1.verifyStudentAccess; } });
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
exports.studentPortalLogin = (0, https_1.onCall)({ cors: true, invoker: "public" }, async (request) => {
    const rawInput = (request.data?.username || "").trim();
    const username = rawInput.toLowerCase();
    const password = (request.data?.password || "").trim();
    const clientIp = (0, ipUtils_1.extractClientIp)(request.rawRequest);
    const userAgent = String(request.rawRequest?.headers?.["user-agent"] || "").slice(0, 200);
    const db = admin.firestore();
    if (request.data?.resume) {
        return await (0, deviceLogin_1.resumeDeviceLogin)(db, request.data.resume, clientIp);
    }
    if (!rawInput || !password) {
        throw new https_1.HttpsError("invalid-argument", "Username and password are required.");
    }
    const oneTime = await (0, deviceLogin_1.findOneTimeLogin)(db, username);
    if (oneTime) {
        return await (0, deviceLogin_1.redeemOneTimeLogin)(db, oneTime, password, request.data?.device, clientIp);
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
                return (0, passwordHash_1.verifyPassword)(password, data.portalPasswordHash, data.portalPassword);
            });
            if (matched) {
                const enrollData = matched.data();
                const formEmail = String(enrollData.personalDetails?.email || enrollData.submittedBy || "")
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
                            throw new https_1.HttpsError("permission-denied", "Your enrollment application was rejected. Please contact the administrator.");
                        }
                        if (linkedData.approvalStatus === "pending" || linkedData.status === "pending_approval") {
                            throw new https_1.HttpsError("permission-denied", "Your enrollment is pending admin approval. Once approved by the administrator, your student account will be activated.");
                        }
                        if (linkedData.status === "inactive") {
                            throw new https_1.HttpsError("permission-denied", "Your account is inactive. Contact your admin.");
                        }
                        await enforceStudentIp(db, linkedDoc.id, clientIp, "login");
                        return await mintStudentToken(db, linkedDoc.id, linkedData);
                    }
                }
                if (enrollData.approvalStatus === "rejected" || enrollData.status === "rejected") {
                    throw new https_1.HttpsError("permission-denied", "Your enrollment application was rejected. Please contact the administrator.");
                }
                if (enrollData.approvalStatus === "approved" || enrollData.status === "approved") {
                    throw new https_1.HttpsError("failed-precondition", "Your enrollment was approved, but no student account exists for it. Please contact the administrator.");
                }
                throw new https_1.HttpsError("permission-denied", "Your enrollment is pending admin approval. Once approved by the administrator, your student account will be activated.");
            }
        }
        throw new https_1.HttpsError("unauthenticated", "Invalid username or password.");
    }
    const studentDoc = snap.docs[0];
    const studentData = studentDoc.data();
    const ok = (0, passwordHash_1.verifyPassword)(password, studentData.portalPasswordHash, studentData.portalPassword);
    if (!ok) {
        throw new https_1.HttpsError("unauthenticated", "Invalid username or password.");
    }
    // Check approval / active status AFTER password check to avoid leaking account state
    if (studentData.approvalStatus === "rejected") {
        throw new https_1.HttpsError("permission-denied", "Your enrollment application was rejected. Please contact the administrator.");
    }
    if (studentData.approvalStatus === "pending" ||
        studentData.status === "pending_approval") {
        throw new https_1.HttpsError("permission-denied", "Your enrollment is pending admin approval. Once approved by the administrator, your student account will be activated.");
    }
    if (studentData.status === "inactive") {
        throw new https_1.HttpsError("permission-denied", "Your account is inactive. Contact your admin.");
    }
    // Check per-student IP policy & record login IP
    await enforceStudentIp(db, studentDoc.id, clientIp, "login");
    return await mintStudentToken(db, studentDoc.id, studentData);
});
async function enforceStudentIp(db, studentDocId, clientIp, source) {
    const secSnap = await db.collection("studentSecurity").doc(studentDocId).get();
    const policy = secSnap.exists ? secSnap.data() : null;
    // "login" is the password path. It is off once a student has moved to one-time
    // logins, so an old password that was passed around stops working.
    if (source === "login" && secSnap.data()?.passwordLoginDisabled === true) {
        throw new https_1.HttpsError("permission-denied", "Password sign-in is switched off for your account. Use your registered device, or ask your admin for a one-time login.");
    }
    if (clientIp) {
        await (0, ipUtils_1.recordStudentIpEvent)(db, studentDocId, clientIp, source).catch(() => { });
    }
    const check = (0, ipUtils_1.evaluateIpPolicy)(clientIp, policy);
    if (!check.allowed) {
        await (0, ipUtils_1.writeSecurityAuditLog)(db, {
            type: "ip_login_denied",
            studentDocId,
            ip: clientIp,
            source,
            reason: check.reason,
            matchedRule: check.matchedRule || "",
        });
        throw new https_1.HttpsError("permission-denied", check.message || "Access from your IP address is blocked.");
    }
}
async function handleTempBatchLogin(db, credDoc, password, clientIp, userAgent) {
    const credData = credDoc.data();
    const passwordOk = (0, passwordHash_1.verifyPassword)(password, credData.passwordHash);
    if (!passwordOk) {
        throw new https_1.HttpsError("unauthenticated", "Invalid username or password.");
    }
    // Enforce credential-level IP blocklist
    const blockedIps = Array.isArray(credData.blockedIps) ? credData.blockedIps : [];
    if (clientIp && blockedIps.some((rule) => (0, ipUtils_1.ipMatchesRule)(clientIp, rule))) {
        await (0, ipUtils_1.writeSecurityAuditLog)(db, {
            type: "temp_login_denied",
            reason: "blocked_ip",
            credentialId: credDoc.id,
            username: String(credData.username || ""),
            ip: clientIp,
        });
        throw new https_1.HttpsError("permission-denied", "Access from your IP address is blocked by the administrator.");
    }
    const credRef = credDoc.ref;
    const sessionRef = db.collection("tempBatchSessions").doc();
    const customUid = `temp_${sessionRef.id}`;
    const nowIso = new Date().toISOString();
    const txResult = await db.runTransaction(async (tx) => {
        const freshSnap = await tx.get(credRef);
        if (!freshSnap.exists) {
            throw new https_1.HttpsError("unauthenticated", "Invalid username or password.");
        }
        const fresh = freshSnap.data() || {};
        if (fresh.status === "revoked") {
            throw new https_1.HttpsError("permission-denied", "These temporary credentials have been revoked by the administrator. Please request new credentials.");
        }
        const expiresAtMs = Number(fresh.expiresAtMs || 0);
        if (expiresAtMs > 0 && Date.now() > expiresAtMs) {
            throw new https_1.HttpsError("deadline-exceeded", "These temporary credentials have expired. Please request new credentials from your administrator.");
        }
        const maxLogins = Number(fresh.maxLogins || 0);
        const loginCount = Number(fresh.loginCount || 0);
        if (maxLogins > 0 && loginCount >= maxLogins) {
            throw new https_1.HttpsError("resource-exhausted", "Maximum login limit reached for these temporary credentials. Please contact your administrator.");
        }
        const nextCount = loginCount + 1;
        const batchId = String(fresh.batchId || "");
        const batchName = String(fresh.batchName || batchId);
        const batchSlug = batchName.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 5) || "BATCH";
        const displayName = `Student #${nextCount}`;
        const studentId = `TMP-${batchSlug}-${String(nextCount).padStart(2, "0")}`;
        tx.update(credRef, {
            loginCount: firestore_1.FieldValue.increment(1),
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
    await db.collection("users").doc(customUid).set({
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
    }, { merge: true });
    await (0, ipUtils_1.writeSecurityAuditLog)(db, {
        type: "temp_login_success",
        credentialId: credDoc.id,
        sessionId: sessionRef.id,
        username: String(credData.username || ""),
        batchId: txResult.batchId,
        ip: clientIp,
    });
    return {
        customToken,
        sessionType: "temp",
        tempSessionId: sessionRef.id,
        tempBatchId: txResult.batchId,
        tempCredentialId: credDoc.id,
        displayName: txResult.displayName,
        studentId: txResult.studentId,
    };
}
async function mintStudentToken(db, studentDocId, studentData) {
    const customUid = `portal_${studentDocId}`;
    const customToken = await admin.auth().createCustomToken(customUid, {
        studentRecordId: studentDocId,
        role: "student",
    });
    await db.collection("users").doc(customUid).set({
        role: "student",
        name: studentData.name || "",
        email: studentData.email || "",
        studentRecordId: studentDocId,
        updatedAt: new Date().toISOString(),
    }, { merge: true });
    return {
        customToken,
        sessionType: "student",
        studentRecordId: studentDocId,
    };
}

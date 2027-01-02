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
exports.verifyStudentAccess = exports.manageAccessSecurity = void 0;
const crypto = __importStar(require("crypto"));
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const coHostAccounts_1 = require("../liveClasses/coHostAccounts");
const passwordHash_1 = require("../auth/passwordHash");
const deviceLogin_1 = require("../auth/deviceLogin");
const ipUtils_1 = require("./ipUtils");
function str(val) {
    return typeof val === "string" ? val.trim() : "";
}
function cleanIpList(val) {
    if (!Array.isArray(val))
        return [];
    const out = new Set();
    for (const item of val) {
        const norm = (0, ipUtils_1.normalizeIp)(String(item || ""));
        if (!norm)
            continue;
        if (!(0, ipUtils_1.isValidIpOrCidr)(norm)) {
            throw new https_1.HttpsError("invalid-argument", `Invalid IP address or IPv4 CIDR: "${item}"`);
        }
        out.add(norm);
    }
    return Array.from(out);
}
function generateTempUsername(batchName) {
    const slug = batchName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "")
        .slice(0, 8) || "batch";
    const suffix = crypto.randomBytes(2).toString("hex");
    return `tmp-${slug}-${suffix}`;
}
function generateTempPassword() {
    const num = crypto.randomInt(1000, 10000);
    const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const a = letters[crypto.randomInt(0, letters.length)];
    const b = letters[crypto.randomInt(0, letters.length)];
    return `Live@${num}${a}${b}`;
}
async function revokeStudentTokens(db, studentDocId) {
    let revoked = 0;
    // Permanent portal UID
    try {
        await admin.auth().revokeRefreshTokens(`portal_${studentDocId}`);
        revoked++;
    }
    catch {
        // May not exist yet if student never logged in via portal username.
    }
    // Linked Google/anonymous UIDs stored in users where studentRecordId == studentDocId
    const userDocs = await db
        .collection("users")
        .where("studentRecordId", "==", studentDocId)
        .get();
    for (const docSnap of userDocs.docs) {
        if (docSnap.id === `portal_${studentDocId}`)
            continue;
        try {
            await admin.auth().revokeRefreshTokens(docSnap.id);
            revoked++;
        }
        catch {
            // ignore missing auth user
        }
    }
    // Also clear web & mobile single-device session locks so re-auth is required
    await db.collection("students").doc(studentDocId).update({
        activeSessionToken: firestore_1.FieldValue.delete(),
        activeDevice: firestore_1.FieldValue.delete(),
        activeDeviceLoginAt: firestore_1.FieldValue.delete(),
        activeMobileSessionToken: firestore_1.FieldValue.delete(),
        activeMobileDevice: firestore_1.FieldValue.delete(),
        activeMobileLoginAt: firestore_1.FieldValue.delete(),
    }).catch(() => { });
    return revoked;
}
/**
 * Single consolidated admin Cloud Function for:
 *   1) Per-student IP-based blocking / allowlisting & forced sign-out
 *   2) Temporary shared batch credentials (create, list, revoke, kick session, block session IP)
 *   3) Recent security audit logs
 *   4) One-time student logins and the devices registered with them
 *
 * Consolidated into one callable to keep Cloud Run CPU quota usage minimal.
 */
exports.manageAccessSecurity = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError("unauthenticated", "Login required.");
    }
    await (0, coHostAccounts_1.assertFullAdmin)(request.auth.uid);
    const db = admin.firestore();
    const action = str(request.data?.action);
    const adminActor = str(request.auth.token?.email) || request.auth.uid;
    const nowIso = new Date().toISOString();
    switch (action) {
        // ── STUDENT IP SECURITY ───────────────────────────────────────────────
        case "getStudentSecurity": {
            const studentDocId = str(request.data?.studentDocId);
            if (!studentDocId) {
                throw new https_1.HttpsError("invalid-argument", "studentDocId is required.");
            }
            const snap = await db.collection("studentSecurity").doc(studentDocId).get();
            const data = (snap.exists ? snap.data() : {});
            return {
                studentDocId,
                ipMode: data.ipMode || "off",
                blockedIps: Array.isArray(data.blockedIps) ? data.blockedIps : [],
                allowedIps: Array.isArray(data.allowedIps) ? data.allowedIps : [],
                note: data.note || "",
                lastIp: data.lastIp || "",
                lastIpAt: data.lastIpAt || "",
                knownIps: Array.isArray(data.knownIps) ? data.knownIps : [],
                forceLogoutAtMs: data.forceLogoutAtMs || 0,
                updatedAt: data.updatedAt || "",
                updatedBy: data.updatedBy || "",
            };
        }
        case "listStudentSecuritySummary": {
            const snap = await db.collection("studentSecurity").get();
            const items = {};
            for (const docSnap of snap.docs) {
                const d = docSnap.data();
                items[docSnap.id] = {
                    ipMode: d.ipMode || "off",
                    blockedCount: Array.isArray(d.blockedIps) ? d.blockedIps.length : 0,
                    allowedCount: Array.isArray(d.allowedIps) ? d.allowedIps.length : 0,
                    lastIp: d.lastIp || "",
                    lastIpAt: d.lastIpAt || "",
                };
            }
            return { items };
        }
        case "updateStudentIpPolicy": {
            const studentDocId = str(request.data?.studentDocId);
            if (!studentDocId) {
                throw new https_1.HttpsError("invalid-argument", "studentDocId is required.");
            }
            const studentSnap = await db.collection("students").doc(studentDocId).get();
            if (!studentSnap.exists) {
                throw new https_1.HttpsError("not-found", "Student record not found.");
            }
            const rawMode = str(request.data?.ipMode);
            const ipMode = rawMode === "blocklist" || rawMode === "allowlist" ? rawMode : "off";
            const blockedIps = cleanIpList(request.data?.blockedIps);
            const allowedIps = cleanIpList(request.data?.allowedIps);
            const note = str(request.data?.note);
            const forceLogout = request.data?.forceLogout === true;
            const updates = {
                studentDocId,
                ipMode,
                blockedIps,
                allowedIps,
                note,
                updatedAt: nowIso,
                updatedBy: adminActor,
                ...(forceLogout ? { forceLogoutAtMs: Date.now() } : {}),
            };
            await db.collection("studentSecurity").doc(studentDocId).set(updates, { merge: true });
            let revokedCount = 0;
            if (forceLogout) {
                revokedCount = await revokeStudentTokens(db, studentDocId);
            }
            await (0, ipUtils_1.writeSecurityAuditLog)(db, {
                type: "ip_policy_updated",
                actor: adminActor,
                studentDocId,
                studentName: str(studentSnap.data()?.name),
                ipMode,
                blockedIps,
                allowedIps,
                forceLogout,
                revokedCount,
            });
            return {
                studentDocId,
                ipMode,
                blockedIps,
                allowedIps,
                note,
                revokedCount,
            };
        }
        case "quickBlockStudentIp": {
            const studentDocId = str(request.data?.studentDocId);
            const rawIp = (0, ipUtils_1.normalizeIp)(str(request.data?.ip));
            const forceLogout = request.data?.forceLogout !== false;
            if (!studentDocId || !(0, ipUtils_1.isValidIpOrCidr)(rawIp)) {
                throw new https_1.HttpsError("invalid-argument", "Valid studentDocId and IP/CIDR are required.");
            }
            const ref = db.collection("studentSecurity").doc(studentDocId);
            const snap = await ref.get();
            const existing = (snap.data() || {});
            const blocked = new Set(Array.isArray(existing.blockedIps) ? existing.blockedIps : []);
            blocked.add(rawIp);
            const nextMode = existing.ipMode === "allowlist" ? "allowlist" : "blocklist";
            await ref.set({
                studentDocId,
                ipMode: nextMode,
                blockedIps: Array.from(blocked),
                updatedAt: nowIso,
                updatedBy: adminActor,
                ...(forceLogout ? { forceLogoutAtMs: Date.now() } : {}),
            }, { merge: true });
            let revokedCount = 0;
            if (forceLogout) {
                revokedCount = await revokeStudentTokens(db, studentDocId);
            }
            await (0, ipUtils_1.writeSecurityAuditLog)(db, {
                type: "ip_blocked",
                actor: adminActor,
                studentDocId,
                ip: rawIp,
                forceLogout,
                revokedCount,
            });
            return {
                studentDocId,
                ipMode: nextMode,
                blockedIps: Array.from(blocked),
                revokedCount,
            };
        }
        case "forceLogoutStudent": {
            const studentDocId = str(request.data?.studentDocId);
            if (!studentDocId) {
                throw new https_1.HttpsError("invalid-argument", "studentDocId is required.");
            }
            await db.collection("studentSecurity").doc(studentDocId).set({
                studentDocId,
                forceLogoutAtMs: Date.now(),
                updatedAt: nowIso,
                updatedBy: adminActor,
            }, { merge: true });
            // Otherwise a registered device would sign itself straight back in.
            await (0, deviceLogin_1.removeStudentDevices)(db, studentDocId, ["phone", "web"], adminActor);
            const revokedCount = await revokeStudentTokens(db, studentDocId);
            await (0, ipUtils_1.writeSecurityAuditLog)(db, {
                type: "student_force_logout",
                actor: adminActor,
                studentDocId,
                revokedCount,
            });
            return { studentDocId, revokedCount };
        }
        // ── ONE-TIME STUDENT LOGINS & REGISTERED DEVICES ──────────────────────
        case "createOneTimeLogins":
            return (0, deviceLogin_1.createOneTimeLogins)(db, request.data, adminActor);
        case "listDeviceLogins":
            return (0, deviceLogin_1.listDeviceLogins)(db);
        case "cancelOneTimeLogin":
            return (0, deviceLogin_1.cancelOneTimeLogin)(db, request.data?.username, adminActor);
        case "removeStudentDevice": {
            const studentDocId = str(request.data?.studentDocId);
            const type = request.data?.deviceType;
            if (!studentDocId || (type !== "phone" && type !== "web")) {
                throw new https_1.HttpsError("invalid-argument", "studentDocId and deviceType are required.");
            }
            const removed = await (0, deviceLogin_1.removeStudentDevices)(db, studentDocId, [type], adminActor);
            return { studentDocId, removed };
        }
        case "setStudentPasswordLogin": {
            const studentDocId = str(request.data?.studentDocId);
            if (!studentDocId) {
                throw new https_1.HttpsError("invalid-argument", "studentDocId is required.");
            }
            return (0, deviceLogin_1.setPasswordLogin)(db, studentDocId, request.data?.enabled !== false, adminActor);
        }
        // ── TEMPORARY SHARED BATCH CREDENTIALS ────────────────────────────────
        case "listTempCredentials": {
            const batchIdFilter = str(request.data?.batchId);
            const credSnap = await db.collection("tempBatchCredentials").get();
            const sessSnap = await db.collection("tempBatchSessions").get();
            const sessionsByCred = new Map();
            for (const sDoc of sessSnap.docs) {
                const s = sDoc.data();
                const cid = str(s.credentialId);
                const list = sessionsByCred.get(cid) || [];
                list.push({
                    id: sDoc.id,
                    uid: str(s.uid),
                    displayName: str(s.displayName),
                    loginIp: str(s.loginIp),
                    userAgent: str(s.userAgent),
                    status: str(s.status) || "active",
                    createdAtIso: str(s.createdAtIso),
                    lastSeenAtIso: str(s.lastSeenAtIso),
                    revokedAtIso: str(s.revokedAtIso),
                });
                sessionsByCred.set(cid, list);
            }
            const items = credSnap.docs
                .map((d) => {
                const c = d.data();
                const sessions = (sessionsByCred.get(d.id) || []).sort((a, b) => String(b.createdAtIso || "").localeCompare(String(a.createdAtIso || "")));
                const activeSessionCount = sessions.filter((x) => x.status === "active").length;
                const expiresAtMs = Number(c.expiresAtMs || 0);
                const isExpired = expiresAtMs > 0 && Date.now() > expiresAtMs;
                return {
                    id: d.id,
                    batchId: str(c.batchId),
                    batchName: str(c.batchName),
                    label: str(c.label),
                    username: str(c.username),
                    status: c.status === "revoked" ? "revoked" : isExpired ? "expired" : "active",
                    rawStatus: str(c.status),
                    maxLogins: Number(c.maxLogins || 0),
                    loginCount: Number(c.loginCount || 0),
                    activeSessionCount,
                    expiresAtMs,
                    blockedIps: Array.isArray(c.blockedIps) ? c.blockedIps : [],
                    revokeMode: str(c.revokeMode),
                    sessionsRevokedAtMs: Number(c.sessionsRevokedAtMs || 0),
                    createdAtIso: str(c.createdAtIso),
                    createdBy: str(c.createdBy),
                    revokedAtIso: str(c.revokedAtIso),
                    revokedBy: str(c.revokedBy),
                    sessions,
                };
            })
                .filter((item) => !batchIdFilter || batchIdFilter === "all" || item.batchId === batchIdFilter)
                .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
            return { items };
        }
        case "createTempCredential": {
            const batchId = str(request.data?.batchId);
            const label = str(request.data?.label);
            const customUsername = str(request.data?.username).toLowerCase();
            const maxLoginsRaw = Number(request.data?.maxLogins || 0);
            const expiresInMinutesRaw = Number(request.data?.expiresInMinutes || 0);
            if (!batchId) {
                throw new https_1.HttpsError("invalid-argument", "Target batch is required.");
            }
            const batchSnap = await db.collection("batches").doc(batchId).get();
            if (!batchSnap.exists) {
                throw new https_1.HttpsError("not-found", "Target batch not found.");
            }
            const batchName = str(batchSnap.data()?.name) || batchId;
            if (customUsername && !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(customUsername)) {
                throw new https_1.HttpsError("invalid-argument", "Username must be 3–32 characters (letters, numbers, dot, dash, underscore).");
            }
            const maxLogins = Number.isFinite(maxLoginsRaw) && maxLoginsRaw > 0
                ? Math.floor(maxLoginsRaw)
                : 0;
            const expiresAtMs = Number.isFinite(expiresInMinutesRaw) && expiresInMinutesRaw > 0
                ? Date.now() + Math.floor(expiresInMinutesRaw) * 60000
                : 0;
            const password = generateTempPassword();
            const passwordHash = (0, passwordHash_1.hashPassword)(password);
            const credRef = db.collection("tempBatchCredentials").doc();
            const created = await db.runTransaction(async (tx) => {
                let username = customUsername;
                if (username) {
                    const uRef = db.collection("usernames").doc(username);
                    const uSnap = await tx.get(uRef);
                    if (uSnap.exists) {
                        throw new https_1.HttpsError("already-exists", "This username is already taken.");
                    }
                }
                else {
                    for (let i = 0; i < 10; i++) {
                        const candidate = generateTempUsername(batchName);
                        const uSnap = await tx.get(db.collection("usernames").doc(candidate));
                        if (!uSnap.exists) {
                            username = candidate;
                            break;
                        }
                    }
                    if (!username) {
                        username = `tmp-${credRef.id.slice(0, 8).toLowerCase()}`;
                    }
                }
                tx.set(db.collection("usernames").doc(username), {
                    username,
                    type: "temp_batch",
                    credentialId: credRef.id,
                    batchId,
                    createdAt: firestore_1.FieldValue.serverTimestamp(),
                });
                tx.set(credRef, {
                    id: credRef.id,
                    batchId,
                    batchName,
                    label: label || `${batchName} Live Session`,
                    username,
                    passwordHash, // Never store plaintext password!
                    status: "active",
                    maxLogins,
                    loginCount: 0,
                    expiresAtMs,
                    blockedIps: [],
                    sessionsRevokedAtMs: 0,
                    createdAt: firestore_1.FieldValue.serverTimestamp(),
                    createdAtIso: nowIso,
                    createdBy: adminActor,
                });
                return { username };
            });
            await (0, ipUtils_1.writeSecurityAuditLog)(db, {
                type: "temp_cred_created",
                actor: adminActor,
                credentialId: credRef.id,
                username: created.username,
                batchId,
                batchName,
                maxLogins,
                expiresAtMs,
            });
            return {
                id: credRef.id,
                batchId,
                batchName,
                label: label || `${batchName} Live Session`,
                username: created.username,
                password, // Returned ONCE on creation only!
                maxLogins,
                expiresAtMs,
                createdAtIso: nowIso,
            };
        }
        case "revokeTempCredential": {
            const credentialId = str(request.data?.credentialId);
            // Default: keep already logged-in students active; block ONLY new logins.
            const mode = request.data?.mode === "logout_sessions"
                ? "logout_sessions"
                : "keep_sessions";
            if (!credentialId) {
                throw new https_1.HttpsError("invalid-argument", "credentialId is required.");
            }
            const credRef = db.collection("tempBatchCredentials").doc(credentialId);
            const credSnap = await credRef.get();
            if (!credSnap.exists) {
                throw new https_1.HttpsError("not-found", "Temporary credential not found.");
            }
            const credData = credSnap.data() || {};
            const updatePayload = {
                status: "revoked",
                revokedAtIso: nowIso,
                revokedBy: adminActor,
                revokeMode: mode,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            };
            let loggedOutCount = 0;
            if (mode === "logout_sessions") {
                updatePayload.sessionsRevokedAtMs = Date.now();
                const sessSnap = await db
                    .collection("tempBatchSessions")
                    .where("credentialId", "==", credentialId)
                    .get();
                const batch = db.batch();
                const uids = [];
                for (const sDoc of sessSnap.docs) {
                    const s = sDoc.data();
                    if (s.status === "active") {
                        batch.update(sDoc.ref, {
                            status: "revoked",
                            revokedAtIso: nowIso,
                            revokedBy: adminActor,
                        });
                        if (str(s.uid))
                            uids.push(str(s.uid));
                        loggedOutCount++;
                    }
                }
                batch.update(credRef, updatePayload);
                await batch.commit();
                await Promise.all(uids.map((uid) => admin.auth().revokeRefreshTokens(uid).catch(() => { })));
            }
            else {
                await credRef.update(updatePayload);
            }
            await (0, ipUtils_1.writeSecurityAuditLog)(db, {
                type: mode === "logout_sessions" ? "temp_cred_logout_all" : "temp_cred_revoked",
                actor: adminActor,
                credentialId,
                username: str(credData.username),
                batchId: str(credData.batchId),
                mode,
                loggedOutCount,
            });
            return {
                credentialId,
                status: "revoked",
                mode,
                loggedOutCount,
            };
        }
        case "kickTempSession": {
            const sessionId = str(request.data?.sessionId);
            const alsoBlockIp = request.data?.blockIp === true;
            if (!sessionId) {
                throw new https_1.HttpsError("invalid-argument", "sessionId is required.");
            }
            const sessRef = db.collection("tempBatchSessions").doc(sessionId);
            const sessSnap = await sessRef.get();
            if (!sessSnap.exists) {
                throw new https_1.HttpsError("not-found", "Temporary session not found.");
            }
            const sessData = sessSnap.data() || {};
            const uid = str(sessData.uid);
            const loginIp = (0, ipUtils_1.normalizeIp)(str(sessData.loginIp));
            const credentialId = str(sessData.credentialId);
            await sessRef.update({
                status: "kicked",
                revokedAtIso: nowIso,
                revokedBy: adminActor,
            });
            if (uid) {
                await admin.auth().revokeRefreshTokens(uid).catch(() => { });
            }
            if (alsoBlockIp && loginIp && credentialId) {
                const credRef = db.collection("tempBatchCredentials").doc(credentialId);
                await credRef.update({
                    blockedIps: firestore_1.FieldValue.arrayUnion(loginIp),
                });
            }
            await (0, ipUtils_1.writeSecurityAuditLog)(db, {
                type: "temp_session_kicked",
                actor: adminActor,
                sessionId,
                credentialId,
                loginIp,
                alsoBlockIp,
            });
            return { sessionId, status: "kicked", blockedIp: alsoBlockIp ? loginIp : "" };
        }
        case "listSecurityLogs": {
            const limitRaw = Number(request.data?.limit || 40);
            const limit = Math.min(Math.max(limitRaw, 1), 100);
            const snap = await db
                .collection("securityAuditLogs")
                .orderBy("atIso", "desc")
                .limit(limit)
                .get();
            const items = snap.docs.map((d) => ({
                id: d.id,
                ...d.data(),
            }));
            return { items };
        }
        default:
            throw new https_1.HttpsError("invalid-argument", `Unknown action: "${action}"`);
    }
});
/**
 * Called by signed-in students (web & Android) on Google Sign-In and session resume.
 * Enforces server-side IP blocking / allowlisting for individual students and verifies
 * temporary batch session revocation status.
 */
exports.verifyStudentAccess = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError("unauthenticated", "Login required.");
    }
    const db = admin.firestore();
    const uid = request.auth.uid;
    const clientIp = (0, ipUtils_1.extractClientIp)(request.rawRequest);
    const source = request.data?.source === "google" ? "google" : "session";
    // 1. Temporary batch session check
    const tempSessionId = str(request.auth.token?.tempSessionId) ||
        (uid.startsWith("temp_") ? uid.slice(5) : "");
    if (tempSessionId) {
        const sessSnap = await db.collection("tempBatchSessions").doc(tempSessionId).get();
        if (!sessSnap.exists) {
            return {
                allowed: false,
                reason: "temp_session_revoked",
                ip: clientIp,
                message: "Your temporary session is no longer valid. Please request new credentials.",
            };
        }
        const sess = sessSnap.data() || {};
        if (sess.status !== "active") {
            return {
                allowed: false,
                reason: "temp_session_revoked",
                ip: clientIp,
                message: sess.status === "kicked"
                    ? "Your session was ended by the administrator."
                    : "Your temporary session was revoked by the administrator. Please request new credentials.",
            };
        }
        // Check credential-level IP blocks
        const credId = str(sess.credentialId);
        if (credId && clientIp) {
            const credSnap = await db.collection("tempBatchCredentials").doc(credId).get();
            const blocked = Array.isArray(credSnap.data()?.blockedIps)
                ? credSnap.data()?.blockedIps
                : [];
            if (blocked.some((rule) => (0, ipUtils_1.ipMatchesRule)(clientIp, rule))) {
                return {
                    allowed: false,
                    reason: "blocked_ip",
                    ip: clientIp,
                    message: "Access from your IP address is blocked by the administrator.",
                };
            }
        }
        await sessSnap.ref.update({
            lastSeenAtIso: new Date().toISOString(),
            ...(clientIp ? { lastIp: clientIp } : {}),
        }).catch(() => { });
        return { allowed: true, isTempBatchUser: true, ip: clientIp };
    }
    // 2. Individual student IP policy & force-logout check
    let studentDocId = str(request.auth.token?.studentRecordId) || str(request.data?.studentRecordId);
    if (!studentDocId) {
        const userSnap = await db.collection("users").doc(uid).get();
        studentDocId = str(userSnap.data()?.studentRecordId);
    }
    if (!studentDocId) {
        return { allowed: true, ip: clientIp };
    }
    const secSnap = await db.collection("studentSecurity").doc(studentDocId).get();
    const policy = secSnap.exists ? secSnap.data() : null;
    if (clientIp) {
        await (0, ipUtils_1.recordStudentIpEvent)(db, studentDocId, clientIp, source).catch(() => { });
    }
    // A registered device must still be registered.
    const bindingId = str(request.auth.token?.bindingId);
    if (bindingId) {
        const device = await (0, deviceLogin_1.checkDeviceSession)(db, {
            studentDocId,
            bindingId,
            deviceType: str(request.auth.token?.deviceType),
            device: request.data?.device,
            ip: clientIp,
        });
        if (!device.allowed)
            return { ...device, ip: clientIp };
    }
    else if (uid.startsWith("portal_") && secSnap.data()?.passwordLoginDisabled === true) {
        return {
            allowed: false,
            reason: "password_off",
            ip: clientIp,
            message: "Password sign-in is switched off for your account. Ask your admin for a one-time login.",
        };
    }
    const ipCheck = (0, ipUtils_1.evaluateIpPolicy)(clientIp, policy);
    if (!ipCheck.allowed) {
        await (0, ipUtils_1.writeSecurityAuditLog)(db, {
            type: "ip_login_denied",
            studentDocId,
            uid,
            ip: clientIp,
            source,
            reason: ipCheck.reason,
            matchedRule: ipCheck.matchedRule || "",
        });
        return {
            allowed: false,
            reason: ipCheck.reason,
            ip: clientIp,
            message: ipCheck.message,
        };
    }
    return { allowed: true, ip: clientIp };
});

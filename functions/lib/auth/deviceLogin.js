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
exports.findOneTimeLogin = findOneTimeLogin;
exports.redeemOneTimeLogin = redeemOneTimeLogin;
exports.resumeDeviceLogin = resumeDeviceLogin;
exports.checkDeviceSession = checkDeviceSession;
exports.createOneTimeLogins = createOneTimeLogins;
exports.listDeviceLogins = listDeviceLogins;
exports.cancelOneTimeLogin = cancelOneTimeLogin;
exports.removeStudentDevices = removeStudentDevices;
exports.setPasswordLogin = setPasswordLogin;
/**
 * One-time student logins.
 *
 * The admin creates a username + password that works exactly once. Whoever
 * uses it first has their phone (or computer) registered to that student, and
 * stays signed in on it. A student has at most one phone and one computer.
 *
 * A device is recognised by a random key that it generated itself and that
 * never leaves it except to prove who it is. The IP address is recorded for
 * the admin, but is not used to recognise a device: a phone's IP changes every
 * time it moves between Wi-Fi and mobile data.
 *
 *   oneTimeLogins/{username}              server only
 *   studentDevices/{studentDocId}_{type}  the student may read their own
 */
const crypto = __importStar(require("crypto"));
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const passwordHash_1 = require("./passwordHash");
const ipUtils_1 = require("../security/ipUtils");
const CODES = "oneTimeLogins";
const DEVICES = "studentDevices";
/** No 0/o or 1/i/l, so a code can be copied off a paper slip without mistakes. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const USERNAME_PATTERN = /^ka-[a-hjkmnp-z2-9]{6}$/;
const MAX_WRONG_PASSWORDS = 10;
const MAX_VALID_DAYS = 90;
const MAX_STUDENTS_PER_CALL = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const ALREADY_USED = "This one-time login has already been used. Ask your admin for a new one.";
function text(value, max = 200) {
    return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function sha256(value) {
    return crypto.createHash("sha256").update(value).digest("hex");
}
function sameHash(a, b) {
    const x = Buffer.from(a, "utf8");
    const y = Buffer.from(b, "utf8");
    return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function randomText(length) {
    let out = "";
    for (let i = 0; i < length; i++)
        out += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
    return out;
}
/** Codes are typed by hand: ignore capitals, spaces and the dash on the slip. */
function tidyPassword(password) {
    return password.toLowerCase().replace(/[\s-]/g, "");
}
function readDevice(raw) {
    const d = (raw || {});
    const type = d.type === "phone" || d.type === "web" ? d.type : null;
    const secret = typeof d.secret === "string" ? d.secret : "";
    if (!type || !/^[A-Za-z0-9_-]{32,128}$/.test(secret))
        return null;
    return {
        type,
        secret,
        name: text(d.name, 80) || (type === "phone" ? "Phone" : "Computer"),
        hardwareId: text(d.hardwareId, 100),
    };
}
/** True when the key (and, on a phone, the hardware) is the registered one. */
function isSameDevice(record, device) {
    if (!sameHash(String(record.secretHash || ""), sha256(device.secret)))
        return false;
    const hardware = String(record.hardwareHash || "");
    return !hardware || sameHash(hardware, sha256(device.hardwareId));
}
const deviceRef = (db, studentDocId, type) => db.collection(DEVICES).doc(`${studentDocId}_${type}`);
/** Why this student may not sign in at all, or "" when they may. */
function studentBlocker(student) {
    if (!student)
        return "This student account no longer exists. Contact your admin.";
    if (student.approvalStatus === "rejected") {
        return "Your enrollment application was rejected. Please contact the administrator.";
    }
    if (student.approvalStatus === "pending" || student.status === "pending_approval") {
        return "Your enrollment is pending admin approval.";
    }
    if (student.status === "inactive")
        return "Your account is inactive. Contact your admin.";
    return "";
}
async function assertIpAllowed(db, studentDocId, ip) {
    const snap = await db.collection("studentSecurity").doc(studentDocId).get();
    const check = (0, ipUtils_1.evaluateIpPolicy)(ip, snap.data());
    if (check.allowed)
        return;
    await (0, ipUtils_1.writeSecurityAuditLog)(db, {
        type: "ip_login_denied",
        studentDocId,
        ip,
        source: "one_time_login",
        reason: check.reason,
        matchedRule: check.matchedRule || "",
    });
    throw new https_1.HttpsError("permission-denied", check.message || "Access from your IP address is blocked.", { reason: "ip" });
}
/** Keeps the IP address and "last seen" of a registered device up to date. */
async function touchDevice(ref, record, ip) {
    const history = Array.isArray(record.ipHistory) ? record.ipHistory : [];
    await ref
        .update({
        lastSeenAtMs: Date.now(),
        ...(ip
            ? {
                lastIp: ip,
                ipHistory: history[0]?.ip === ip
                    ? history
                    : [{ ip, atMs: Date.now() }, ...history].slice(0, 15),
            }
            : {}),
    })
        .catch(() => { });
}
async function signInResult(db, studentDocId, student, device) {
    // The same account as a password sign-in, so results and worksheets stay put.
    const uid = `portal_${studentDocId}`;
    const customToken = await admin.auth().createCustomToken(uid, {
        studentRecordId: studentDocId,
        role: "student",
        deviceType: device.type,
        bindingId: device.bindingId,
    });
    await db.collection("users").doc(uid).set({
        role: "student",
        name: student.name || "",
        email: student.email || "",
        studentRecordId: studentDocId,
        updatedAt: new Date().toISOString(),
    }, { merge: true });
    return {
        customToken,
        sessionType: "student",
        studentRecordId: studentDocId,
        displayName: String(student.name || ""),
        device,
    };
}
/** The one-time login with this username, or null if the name is not one. */
async function findOneTimeLogin(db, username) {
    if (!USERNAME_PATTERN.test(username))
        return null;
    const ref = db.collection(CODES).doc(username);
    return (await ref.get()).exists ? ref : null;
}
/** First use of a one-time login: registers the device and signs the student in. */
async function redeemOneTimeLogin(db, codeRef, password, rawDevice, ip) {
    const username = codeRef.id;
    // Password first, so a wrong guess learns nothing about the code.
    await db.runTransaction(async (tx) => {
        const code = (await tx.get(codeRef)).data() || {};
        if (code.status === "locked") {
            throw new https_1.HttpsError("permission-denied", "This one-time login is locked after too many wrong tries. Ask your admin for a new one.");
        }
        if ((0, passwordHash_1.verifyPassword)(tidyPassword(password), code.passwordHash))
            return;
        const failed = Number(code.failedAttempts || 0) + 1;
        tx.update(codeRef, {
            failedAttempts: failed,
            ...(failed >= MAX_WRONG_PASSWORDS && code.status === "unused" ? { status: "locked" } : {}),
        });
        return "wrong";
    }).then((outcome) => {
        if (outcome === "wrong") {
            throw new https_1.HttpsError("unauthenticated", "Invalid username or password.");
        }
    });
    const code = (await codeRef.get()).data() || {};
    const studentDocId = String(code.studentDocId || "");
    const wanted = code.deviceType === "web" ? "web" : "phone";
    const device = readDevice(rawDevice);
    if (!device) {
        // An app from before this feature. The code is left unused.
        throw new https_1.HttpsError("failed-precondition", "This one-time login needs the latest Karthikeyan Analysis app. Please update the app and try again.");
    }
    if (device.type !== wanted) {
        throw new https_1.HttpsError("failed-precondition", wanted === "phone"
            ? "This one-time login is for your phone. Enter it in the Karthikeyan Analysis app."
            : "This one-time login is for the website on a computer. Ask your admin for a phone login.");
    }
    const studentRef = db.collection("students").doc(studentDocId);
    const student = (await studentRef.get()).data();
    const blocker = studentBlocker(student);
    if (blocker)
        throw new https_1.HttpsError("permission-denied", blocker);
    await assertIpAllowed(db, studentDocId, ip);
    const ref = deviceRef(db, studentDocId, wanted);
    const result = await db.runTransaction(async (tx) => {
        const fresh = (await tx.get(codeRef)).data() || {};
        const current = (await tx.get(ref)).data();
        const registered = current?.status === "active";
        if (fresh.status === "used") {
            // The same device asking again, e.g. the first reply was lost on a bad
            // connection. Anyone else is refused.
            if (registered && current.codeUsername === username && isSameDevice(current, device)) {
                return { bindingId: String(current.bindingId), retry: true, replaced: false };
            }
            throw new https_1.HttpsError("already-exists", ALREADY_USED);
        }
        if (fresh.status !== "unused") {
            throw new https_1.HttpsError("permission-denied", "This one-time login was cancelled. Ask your admin for a new one.");
        }
        if (Number(fresh.expiresAtMs || 0) > 0 && Date.now() > Number(fresh.expiresAtMs)) {
            throw new https_1.HttpsError("deadline-exceeded", "This one-time login has expired. Ask your admin for a new one.");
        }
        const bindingId = crypto.randomBytes(16).toString("hex");
        const now = Date.now();
        tx.set(ref, {
            studentDocId,
            deviceType: wanted,
            uid: `portal_${studentDocId}`,
            bindingId,
            secretHash: sha256(device.secret),
            hardwareHash: wanted === "phone" && device.hardwareId ? sha256(device.hardwareId) : "",
            deviceName: device.name,
            status: "active",
            codeUsername: username,
            registeredAtMs: now,
            registeredIp: ip,
            lastIp: ip,
            lastSeenAtMs: now,
            ipHistory: ip ? [{ ip, atMs: now }] : [],
        });
        tx.update(codeRef, {
            status: "used",
            usedAtMs: now,
            usedIp: ip,
            usedDeviceName: device.name,
        });
        if (fresh.turnOffPassword === true) {
            tx.set(db.collection("studentSecurity").doc(studentDocId), { studentDocId, passwordLoginDisabled: true }, { merge: true });
        }
        return { bindingId, retry: false, replaced: registered || fresh.turnOffPassword === true };
    });
    if (result.replaced) {
        // Ends sessions on a replaced phone and old password sessions. Devices that
        // are still registered sign themselves back in with their own key.
        await admin.auth().revokeRefreshTokens(`portal_${studentDocId}`).catch(() => { });
    }
    if (!result.retry) {
        await (0, ipUtils_1.recordStudentIpEvent)(db, studentDocId, ip, "login").catch(() => { });
        await (0, ipUtils_1.writeSecurityAuditLog)(db, {
            type: "one_time_login_used",
            studentDocId,
            studentName: String(student?.name || ""),
            username,
            deviceType: wanted,
            deviceName: device.name,
            ip,
        });
    }
    return signInResult(db, studentDocId, student, { type: wanted, bindingId: result.bindingId });
}
/** A registered device that has lost its sign-in gets it back with its own key. */
async function resumeDeviceLogin(db, raw, ip) {
    const input = (raw || {});
    const studentDocId = text(input.studentRecordId, 128);
    const device = readDevice(input.device);
    if (!studentDocId || studentDocId.includes("/") || !device) {
        throw new https_1.HttpsError("invalid-argument", "This device is not registered.", {
            reason: "device_removed",
        });
    }
    const ref = deviceRef(db, studentDocId, device.type);
    const record = (await ref.get()).data();
    if (!record || record.status !== "active" || !isSameDevice(record, device)) {
        throw new https_1.HttpsError("permission-denied", "This device is no longer registered. Ask your admin for a new one-time login.", { reason: "device_removed" });
    }
    const student = (await db.collection("students").doc(studentDocId).get()).data();
    const blocker = studentBlocker(student);
    if (blocker)
        throw new https_1.HttpsError("permission-denied", blocker, { reason: "account" });
    await assertIpAllowed(db, studentDocId, ip);
    await touchDevice(ref, record, ip);
    await (0, ipUtils_1.recordStudentIpEvent)(db, studentDocId, ip, "session").catch(() => { });
    return signInResult(db, studentDocId, student, {
        type: device.type,
        bindingId: String(record.bindingId),
    });
}
/**
 * Run on every app start by a signed-in device: is this still the registered
 * one? Also records the IP address it is on now.
 */
async function checkDeviceSession(db, params) {
    const type = params.deviceType === "web" ? "web" : "phone";
    const ref = deviceRef(db, params.studentDocId, type);
    const record = (await ref.get()).data();
    const device = readDevice(params.device);
    // The website inside the app shares the app's sign-in but holds no key, so the
    // key is checked only when one is sent.
    if (!record ||
        record.status !== "active" ||
        record.bindingId !== params.bindingId ||
        (device && device.type === type && !isSameDevice(record, device))) {
        return {
            allowed: false,
            reason: "device_removed",
            message: "This device is no longer registered. Ask your admin for a new one-time login.",
        };
    }
    const student = (await db.collection("students").doc(params.studentDocId).get()).data();
    const blocker = studentBlocker(student);
    if (blocker)
        return { allowed: false, reason: "account", message: blocker };
    await touchDevice(ref, record, params.ip);
    return { allowed: true };
}
// ── Admin ────────────────────────────────────────────────────────────────────
async function createOneTimeLogins(db, data, actor) {
    const ids = Array.from(new Set((Array.isArray(data.studentDocIds) ? data.studentDocIds : [])
        .map((id) => text(id, 128))
        .filter((id) => id && !id.includes("/"))));
    if (ids.length === 0)
        throw new https_1.HttpsError("invalid-argument", "Select at least one student.");
    if (ids.length > MAX_STUDENTS_PER_CALL) {
        throw new https_1.HttpsError("invalid-argument", `Create at most ${MAX_STUDENTS_PER_CALL} logins at a time.`);
    }
    const deviceType = data.deviceType === "web" ? "web" : "phone";
    const validDays = Math.min(Math.max(Math.floor(Number(data.validDays) || 0), 0), MAX_VALID_DAYS);
    const turnOffPassword = data.turnOffPassword !== false;
    const now = Date.now();
    const expiresAtMs = validDays > 0 ? now + validDays * DAY_MS : 0;
    const students = await db.getAll(...ids.map((id) => db.collection("students").doc(id)));
    // Only the newest code of a student works.
    const waiting = await db.collection(CODES).where("status", "in", ["unused", "locked"]).get();
    const earlier = new Map();
    for (const doc of waiting.docs) {
        const d = doc.data();
        if (d.deviceType !== deviceType)
            continue;
        const key = String(d.studentDocId);
        earlier.set(key, [...(earlier.get(key) || []), doc.ref]);
    }
    const items = [];
    const skipped = [];
    for (const snap of students) {
        const student = snap.data();
        const name = String(student?.name || "Student");
        const blocker = studentBlocker(student);
        if (blocker) {
            const reason = !student
                ? "Student not found"
                : student.status === "inactive"
                    ? "Inactive"
                    : "Not approved";
            skipped.push({ studentDocId: snap.id, name, reason });
            continue;
        }
        const password = randomText(8);
        const passwordHash = (0, passwordHash_1.hashPassword)(password);
        let username = "";
        for (let attempt = 0; attempt < 8 && !username; attempt++) {
            const candidate = `ka-${randomText(6)}`;
            const reserved = db.collection("usernames").doc(candidate);
            const codeRef = db.collection(CODES).doc(candidate);
            const batch = db.batch();
            // create() fails if the name is taken, so two admins cannot collide.
            batch.create(reserved, { username: candidate, type: "one_time", studentDocId: snap.id });
            batch.create(codeRef, {
                username: candidate,
                passwordHash,
                studentDocId: snap.id,
                studentName: name,
                deviceType,
                status: "unused",
                turnOffPassword,
                expiresAtMs,
                failedAttempts: 0,
                createdAtMs: now,
                createdBy: actor,
            });
            for (const old of earlier.get(snap.id) || [])
                batch.update(old, { status: "cancelled" });
            try {
                await batch.commit();
                username = candidate;
            }
            catch (err) {
                if (err?.code !== 6)
                    throw err; // 6 = ALREADY_EXISTS
            }
        }
        if (!username) {
            skipped.push({ studentDocId: snap.id, name, reason: "Could not create a username" });
            continue;
        }
        items.push({
            studentDocId: snap.id,
            name,
            studentId: String(student.studentId || ""),
            batchId: String(student.batchId || ""),
            mobileNo: String(student.mobileNo || student.phone || ""),
            username,
            password: `${password.slice(0, 4)}-${password.slice(4)}`,
            deviceType,
            expiresAtMs,
        });
    }
    await (0, ipUtils_1.writeSecurityAuditLog)(db, {
        type: "one_time_logins_created",
        actor,
        count: items.length,
        deviceType,
        validDays,
        turnOffPassword,
        studentDocIds: items.map((i) => i.studentDocId),
    });
    return { items, skipped };
}
async function listDeviceLogins(db) {
    const [devices, codes, passwordOff] = await Promise.all([
        db.collection(DEVICES).where("status", "==", "active").get(),
        db.collection(CODES).where("status", "in", ["unused", "locked"]).get(),
        db.collection("studentSecurity").where("passwordLoginDisabled", "==", true).get(),
    ]);
    return {
        devices: devices.docs.map((doc) => {
            const d = doc.data();
            return {
                studentDocId: String(d.studentDocId),
                deviceType: String(d.deviceType),
                deviceName: String(d.deviceName || ""),
                registeredAtMs: Number(d.registeredAtMs || 0),
                registeredIp: String(d.registeredIp || ""),
                lastIp: String(d.lastIp || ""),
                lastSeenAtMs: Number(d.lastSeenAtMs || 0),
            };
        }),
        codes: codes.docs.map((doc) => {
            const d = doc.data();
            const expiresAtMs = Number(d.expiresAtMs || 0);
            return {
                username: doc.id,
                studentDocId: String(d.studentDocId),
                deviceType: String(d.deviceType),
                status: d.status === "locked"
                    ? "locked"
                    : expiresAtMs > 0 && Date.now() > expiresAtMs
                        ? "expired"
                        : "unused",
                expiresAtMs,
                createdAtMs: Number(d.createdAtMs || 0),
            };
        }),
        passwordOff: passwordOff.docs.map((doc) => doc.id),
    };
}
async function cancelOneTimeLogin(db, rawUsername, actor) {
    const username = text(rawUsername, 40).toLowerCase();
    if (!USERNAME_PATTERN.test(username)) {
        throw new https_1.HttpsError("invalid-argument", "username is required.");
    }
    const ref = db.collection(CODES).doc(username);
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists)
            throw new https_1.HttpsError("not-found", "One-time login not found.");
        if (snap.data()?.status === "used") {
            throw new https_1.HttpsError("failed-precondition", "This login was already used. Remove the registered device instead.");
        }
        tx.update(ref, { status: "cancelled" });
    });
    await (0, ipUtils_1.writeSecurityAuditLog)(db, { type: "one_time_login_cancelled", actor, username });
    return { username };
}
/** Signs a registered device out and forgets it. */
async function removeStudentDevices(db, studentDocId, types, actor) {
    let removed = 0;
    for (const type of types) {
        const ref = deviceRef(db, studentDocId, type);
        if ((await ref.get()).data()?.status !== "active")
            continue;
        // Marked, not deleted: the signed-in device is watching this record.
        await ref.update({
            status: "removed",
            removedAtMs: Date.now(),
            removedBy: actor,
            secretHash: firestore_1.FieldValue.delete(),
        });
        removed++;
    }
    if (removed > 0) {
        await admin.auth().revokeRefreshTokens(`portal_${studentDocId}`).catch(() => { });
        await (0, ipUtils_1.writeSecurityAuditLog)(db, {
            type: "student_device_removed",
            actor,
            studentDocId,
            deviceTypes: types,
        });
    }
    return removed;
}
async function setPasswordLogin(db, studentDocId, enabled, actor) {
    await db
        .collection("studentSecurity")
        .doc(studentDocId)
        .set({ studentDocId, passwordLoginDisabled: !enabled }, { merge: true });
    await (0, ipUtils_1.writeSecurityAuditLog)(db, {
        type: enabled ? "password_login_enabled" : "password_login_disabled",
        actor,
        studentDocId,
    });
    return { studentDocId, enabled };
}

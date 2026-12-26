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
exports.resetMentorPassword = exports.setMentorActive = exports.createMentor = exports.MENTOR_EMAIL_DOMAIN = void 0;
const admin = __importStar(require("firebase-admin"));
const https_1 = require("firebase-functions/v2/https");
const coHostAccounts_1 = require("../liveClasses/coHostAccounts");
/** Mentors sign in with a username; Firebase Auth needs an email, so one is derived from it. */
exports.MENTOR_EMAIL_DOMAIN = "mentor.karthikeyananalysis.app";
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,30}$/;
function cleanList(value) {
    if (!Array.isArray(value))
        return [];
    return [...new Set(value.map((v) => String(v || "").trim()).filter(Boolean))];
}
function checkPassword(password) {
    if (!password || password.length < 6) {
        throw new https_1.HttpsError("invalid-argument", "Password must be at least 6 characters.");
    }
}
/** Admin creates a mentor login with the subjects and batches they may work on. */
exports.createMentor = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth?.uid)
        throw new https_1.HttpsError("unauthenticated", "Login required");
    await (0, coHostAccounts_1.assertFullAdmin)(request.auth.uid);
    const name = String(request.data?.name || "").trim();
    const username = String(request.data?.username || "").trim().toLowerCase();
    const password = String(request.data?.password || "");
    const subjects = cleanList(request.data?.subjects);
    const batchIds = cleanList(request.data?.batchIds);
    if (!name)
        throw new https_1.HttpsError("invalid-argument", "Name is required.");
    if (!USERNAME_RE.test(username)) {
        throw new https_1.HttpsError("invalid-argument", "Username must be 3-31 characters: letters, numbers, dot, dash or underscore.");
    }
    checkPassword(password);
    const email = `${username}@${exports.MENTOR_EMAIL_DOMAIN}`;
    let uid;
    try {
        const record = await admin.auth().createUser({ email, password, displayName: name });
        uid = record.uid;
    }
    catch (err) {
        if (err?.code === "auth/email-already-exists") {
            throw new https_1.HttpsError("already-exists", "This username is already taken.");
        }
        throw new https_1.HttpsError("internal", err?.message || "Could not create the mentor account.");
    }
    const db = admin.firestore();
    const now = new Date().toISOString();
    try {
        const batch = db.batch();
        batch.set(db.collection("users").doc(uid), {
            role: "mentor",
            name,
            email,
            createdAt: now,
        });
        batch.set(db.collection("mentors").doc(uid), {
            uid,
            name,
            username,
            email,
            subjects,
            batchIds,
            active: true,
            createdAt: now,
            createdBy: request.auth.uid,
        });
        await batch.commit();
    }
    catch (err) {
        await admin.auth().deleteUser(uid).catch(() => { });
        throw new https_1.HttpsError("internal", "Could not save the mentor profile. Please retry.");
    }
    return { uid, username, password };
});
/** Admin activates or deactivates a mentor. A deactivated mentor is signed out. */
exports.setMentorActive = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth?.uid)
        throw new https_1.HttpsError("unauthenticated", "Login required");
    await (0, coHostAccounts_1.assertFullAdmin)(request.auth.uid);
    const uid = String(request.data?.uid || "").trim();
    const active = request.data?.active === true;
    if (!uid)
        throw new https_1.HttpsError("invalid-argument", "uid required");
    const ref = admin.firestore().collection("mentors").doc(uid);
    if (!(await ref.get()).exists)
        throw new https_1.HttpsError("not-found", "Mentor not found.");
    await ref.update({ active, updatedAt: new Date().toISOString(), updatedBy: request.auth.uid });
    await admin.auth().updateUser(uid, { disabled: !active });
    if (!active)
        await admin.auth().revokeRefreshTokens(uid);
    return { uid, active };
});
/** Set a new password so the admin can re-share the login. */
exports.resetMentorPassword = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth?.uid)
        throw new https_1.HttpsError("unauthenticated", "Login required");
    await (0, coHostAccounts_1.assertFullAdmin)(request.auth.uid);
    const uid = String(request.data?.uid || "").trim();
    const password = String(request.data?.password || "");
    if (!uid)
        throw new https_1.HttpsError("invalid-argument", "uid required");
    checkPassword(password);
    const snap = await admin.firestore().collection("mentors").doc(uid).get();
    if (!snap.exists)
        throw new https_1.HttpsError("not-found", "Mentor not found.");
    await admin.auth().updateUser(uid, { password });
    return { uid, username: String(snap.data()?.username || ""), password };
});

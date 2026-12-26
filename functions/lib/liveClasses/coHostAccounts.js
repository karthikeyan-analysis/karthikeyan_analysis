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
exports.resetCoHostPassword = exports.deleteCoHost = exports.createCoHost = void 0;
exports.assertFullAdmin = assertFullAdmin;
const admin = __importStar(require("firebase-admin"));
const https_1 = require("firebase-functions/v2/https");
async function assertFullAdmin(uid) {
    const db = admin.firestore();
    const [userSnap, adminSnap] = await Promise.all([
        db.collection("users").doc(uid).get(),
        db.collection("admins").doc(uid).get(),
    ]);
    const user = userSnap.data();
    const adm = adminSnap.data();
    const isAdmin = user?.role === "admin" || adm?.role === "admin";
    if (!isAdmin) {
        throw new https_1.HttpsError("permission-denied", "Only admins can manage staff accounts.");
    }
    // Co-host accounts cannot create/delete other co-hosts.
    if (adm?.kind === "cohost" || user?.adminKind === "cohost") {
        throw new https_1.HttpsError("permission-denied", "Co-hosts cannot manage staff accounts.");
    }
}
function validateCredentials(name, email, password) {
    if (!name.trim())
        throw new https_1.HttpsError("invalid-argument", "Name is required.");
    if (!email.trim() || !email.includes("@")) {
        throw new https_1.HttpsError("invalid-argument", "A valid email is required.");
    }
    if (!password || password.length < 6) {
        throw new https_1.HttpsError("invalid-argument", "Password must be at least 6 characters.");
    }
}
/**
 * Full admin creates a co-host login (email + password) without signing out.
 * Writes users/{uid} + admins/{uid} with kind:"cohost" so they can log in at
 * /admin/login and be selected as Host/Co-Host on live classes.
 */
exports.createCoHost = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth?.uid)
        throw new https_1.HttpsError("unauthenticated", "Login required");
    await assertFullAdmin(request.auth.uid);
    const name = String(request.data?.name || "").trim();
    const email = String(request.data?.email || "").trim().toLowerCase();
    const password = String(request.data?.password || "");
    validateCredentials(name, email, password);
    let userRecord;
    try {
        userRecord = await admin.auth().createUser({
            email,
            password,
            displayName: name,
            emailVerified: false,
        });
    }
    catch (err) {
        if (err?.code === "auth/email-already-exists") {
            throw new https_1.HttpsError("already-exists", "This email is already registered.");
        }
        if (err?.code === "auth/invalid-password") {
            throw new https_1.HttpsError("invalid-argument", "Password is too weak.");
        }
        throw new https_1.HttpsError("internal", err?.message || "Could not create co-host account.");
    }
    const db = admin.firestore();
    const now = new Date().toISOString();
    const profile = {
        uid: userRecord.uid,
        name,
        email,
        role: "admin",
        kind: "cohost",
        adminKind: "cohost",
        createdAt: now,
        createdBy: request.auth.uid,
        status: "active",
    };
    try {
        await Promise.all([
            db.collection("users").doc(userRecord.uid).set({
                role: "admin",
                adminKind: "cohost",
                name,
                email,
                createdAt: now,
                createdBy: request.auth.uid,
            }),
            db.collection("admins").doc(userRecord.uid).set(profile),
        ]);
    }
    catch (err) {
        // Roll back Auth user if Firestore write fails.
        await admin.auth().deleteUser(userRecord.uid).catch(() => { });
        throw new https_1.HttpsError("internal", "Account created in Auth but profile save failed. Please retry.");
    }
    return {
        uid: userRecord.uid,
        name,
        email,
        // Echo password once so the admin UI can show a "share credentials" card.
        // It is not stored anywhere on the server.
        password,
    };
});
/** Soft-disable + delete Auth user for a co-host account only. */
exports.deleteCoHost = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth?.uid)
        throw new https_1.HttpsError("unauthenticated", "Login required");
    await assertFullAdmin(request.auth.uid);
    const uid = String(request.data?.uid || "").trim();
    if (!uid)
        throw new https_1.HttpsError("invalid-argument", "uid required");
    if (uid === request.auth.uid) {
        throw new https_1.HttpsError("invalid-argument", "You cannot delete your own account here.");
    }
    const db = admin.firestore();
    const adminSnap = await db.collection("admins").doc(uid).get();
    if (!adminSnap.exists)
        throw new https_1.HttpsError("not-found", "Co-host not found.");
    const data = adminSnap.data();
    if (data.kind !== "cohost") {
        throw new https_1.HttpsError("failed-precondition", "Only co-host accounts can be deleted from this page.");
    }
    await admin.auth().deleteUser(uid).catch((err) => {
        if (err?.code !== "auth/user-not-found")
            throw err;
    });
    await Promise.all([
        db.collection("admins").doc(uid).delete(),
        db.collection("users").doc(uid).delete(),
    ]);
    return { ok: true };
});
/** Set a new password so the admin can re-share login details. */
exports.resetCoHostPassword = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth?.uid)
        throw new https_1.HttpsError("unauthenticated", "Login required");
    await assertFullAdmin(request.auth.uid);
    const uid = String(request.data?.uid || "").trim();
    const password = String(request.data?.password || "");
    if (!uid)
        throw new https_1.HttpsError("invalid-argument", "uid required");
    if (!password || password.length < 6) {
        throw new https_1.HttpsError("invalid-argument", "Password must be at least 6 characters.");
    }
    const db = admin.firestore();
    const adminSnap = await db.collection("admins").doc(uid).get();
    if (!adminSnap.exists)
        throw new https_1.HttpsError("not-found", "Co-host not found.");
    const data = adminSnap.data();
    if (data.kind !== "cohost") {
        throw new https_1.HttpsError("failed-precondition", "Only co-host passwords can be reset here.");
    }
    await admin.auth().updateUser(uid, { password });
    await db.collection("admins").doc(uid).update({
        passwordUpdatedAt: new Date().toISOString(),
        passwordUpdatedBy: request.auth.uid,
    });
    return {
        uid,
        name: data.name || "",
        email: data.email || "",
        password,
    };
});

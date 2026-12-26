import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { assertFullAdmin } from "../liveClasses/coHostAccounts";

/** Mentors sign in with a username; Firebase Auth needs an email, so one is derived from it. */
export const MENTOR_EMAIL_DOMAIN = "mentor.karthikeyananalysis.app";

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,30}$/;

function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((v) => String(v || "").trim()).filter(Boolean))];
}

function checkPassword(password: string) {
  if (!password || password.length < 6) {
    throw new HttpsError("invalid-argument", "Password must be at least 6 characters.");
  }
}

/** Admin creates a mentor login with the subjects and batches they may work on. */
export const createMentor = onCall({ cors: true }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Login required");
  await assertFullAdmin(request.auth.uid);

  const name = String(request.data?.name || "").trim();
  const username = String(request.data?.username || "").trim().toLowerCase();
  const password = String(request.data?.password || "");
  const subjects = cleanList(request.data?.subjects);
  const batchIds = cleanList(request.data?.batchIds);

  if (!name) throw new HttpsError("invalid-argument", "Name is required.");
  if (!USERNAME_RE.test(username)) {
    throw new HttpsError(
      "invalid-argument",
      "Username must be 3-31 characters: letters, numbers, dot, dash or underscore.",
    );
  }
  checkPassword(password);

  const email = `${username}@${MENTOR_EMAIL_DOMAIN}`;
  let uid: string;
  try {
    const record = await admin.auth().createUser({ email, password, displayName: name });
    uid = record.uid;
  } catch (err: any) {
    if (err?.code === "auth/email-already-exists") {
      throw new HttpsError("already-exists", "This username is already taken.");
    }
    throw new HttpsError("internal", err?.message || "Could not create the mentor account.");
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
  } catch (err) {
    await admin.auth().deleteUser(uid).catch(() => {});
    throw new HttpsError("internal", "Could not save the mentor profile. Please retry.");
  }

  return { uid, username, password };
});

/** Admin activates or deactivates a mentor. A deactivated mentor is signed out. */
export const setMentorActive = onCall({ cors: true }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Login required");
  await assertFullAdmin(request.auth.uid);

  const uid = String(request.data?.uid || "").trim();
  const active = request.data?.active === true;
  if (!uid) throw new HttpsError("invalid-argument", "uid required");

  const ref = admin.firestore().collection("mentors").doc(uid);
  if (!(await ref.get()).exists) throw new HttpsError("not-found", "Mentor not found.");

  await ref.update({ active, updatedAt: new Date().toISOString(), updatedBy: request.auth.uid });
  await admin.auth().updateUser(uid, { disabled: !active });
  if (!active) await admin.auth().revokeRefreshTokens(uid);
  return { uid, active };
});

/** Set a new password so the admin can re-share the login. */
export const resetMentorPassword = onCall({ cors: true }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Login required");
  await assertFullAdmin(request.auth.uid);

  const uid = String(request.data?.uid || "").trim();
  const password = String(request.data?.password || "");
  if (!uid) throw new HttpsError("invalid-argument", "uid required");
  checkPassword(password);

  const snap = await admin.firestore().collection("mentors").doc(uid).get();
  if (!snap.exists) throw new HttpsError("not-found", "Mentor not found.");

  await admin.auth().updateUser(uid, { password });
  return { uid, username: String(snap.data()?.username || ""), password };
});

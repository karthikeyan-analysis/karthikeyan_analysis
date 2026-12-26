import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";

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

/**
 * studentPortalLogin — username + password sign-in for students who cannot use Google.
 *
 * Accepts { username, password } from the client.
 * Looks up the student record in Firestore by portalUsername, validates the password,
 * then mints a custom Firebase Auth token signed with the student's Firestore doc ID as uid.
 * The client signs in with signInWithCustomToken() which triggers onAuthStateChanged.
 */
export const studentPortalLogin = onCall(
  { cors: true, invoker: "public" },
  async (request) => {
    const rawInput = ((request.data?.username as string) || "").trim();
    const username = rawInput.toLowerCase();
    const password = ((request.data?.password as string) || "").trim();

    console.log(`[FUNCTION_AUTH] studentPortalLogin triggered with input: '${rawInput}'`);

    if (!rawInput || !password) {
      console.warn("[FUNCTION_AUTH] Missing username or password in request");
      throw new HttpsError("invalid-argument", "Username and password are required.");
    }

    const db = admin.firestore();

    // 1. Try finding student by portalUsername
    console.log(`[FUNCTION_AUTH] 1. Searching students where portalUsername == '${username}'`);
    let snap = await db
      .collection("students")
      .where("portalUsername", "==", username)
      .limit(1)
      .get();

    // 2. If not found by portalUsername, try matching email
    if (snap.empty) {
      console.log(`[FUNCTION_AUTH] 2. Searching students where email == '${username}'`);
      snap = await db
        .collection("students")
        .where("email", "==", username)
        .limit(1)
        .get();
    }

    // 3. If not found by email, try matching studentId
    if (snap.empty) {
      console.log(`[FUNCTION_AUTH] 3. Searching students where studentId == '${rawInput}'`);
      snap = await db
        .collection("students")
        .where("studentId", "==", rawInput)
        .limit(1)
        .get();
    }

    if (snap.empty) {
      console.error(`[FUNCTION_AUTH] Student record NOT FOUND for input: '${rawInput}'`);
      throw new HttpsError("unauthenticated", "Invalid username or password.");
    }

    const studentDoc = snap.docs[0];
    const studentData = studentDoc.data() as {
      portalPassword?: string;
      status?: string;
      name?: string;
      email?: string;
      portalUsername?: string;
    };

    console.log(`[FUNCTION_AUTH] Found student record. DocId: ${studentDoc.id}, Name: '${studentData.name}', Email: '${studentData.email}', PortalUsername: '${studentData.portalUsername}', Status: '${studentData.status}'`);

    // Check status
    if (studentData.status === "inactive") {
      console.warn(`[FUNCTION_AUTH] Account is INACTIVE for student: ${studentDoc.id}`);
      throw new HttpsError("permission-denied", "Your account is inactive. Contact your admin.");
    }

    // Validate password (stored as plaintext admin-generated code)
    const storedPassword = (studentData.portalPassword || "").trim();
    if (!storedPassword || storedPassword !== password) {
      console.error(`[FUNCTION_AUTH] Password mismatch for student: ${studentDoc.id}. Provided length: ${password.length}, Stored exists: ${Boolean(storedPassword)}`);
      throw new HttpsError("unauthenticated", "Invalid username or password.");
    }

    console.log(`[FUNCTION_AUTH] Password verified! Minting custom token for docId: ${studentDoc.id}`);

    // Mint a custom token. Use the student Firestore doc ID as the Firebase Auth UID.
    // The onAuthStateChanged handler → fetchUserData will then load the full student profile.
    const customUid = `portal_${studentDoc.id}`;
    const customToken = await admin.auth().createCustomToken(customUid, {
      studentRecordId: studentDoc.id,
      role: "student",
    });

    // Always write/refresh the users/{uid} doc so fetchUserData always has
    // up-to-date role, name, email, and studentRecordId — even on repeated logins.
    const userDocRef = db.collection("users").doc(customUid);
    await userDocRef.set(
      {
        role: "student",
        name: studentData.name || "",
        email: (studentDoc.data().email as string | undefined) || "",
        studentRecordId: studentDoc.id,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );

    return { customToken };
  },
);

import { signInWithCustomToken, signOut, type User } from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { auth, functions } from "../../../config/firebase";

/**
 * A username student's own account, the same on every sign-in and device, so
 * their test results and worksheets stay with them. Anonymous sign-in gives a
 * new account each time, which lost them on logout.
 */
export const isPortalAccount = (uid: string) => uid.startsWith("portal_");

/**
 * Signs in to that account. Returns null when it cannot (function not deployed,
 * offline, or a password only the enrollment form knows); the caller then signs
 * in anonymously as before, so nobody is locked out.
 */
export async function signInStudentAccount(
  studentRecordId: string,
  username: string,
  password: string,
): Promise<User | null> {
  try {
    const login = httpsCallable<{ username: string; password: string }, { customToken: string }>(
      functions,
      "studentPortalLogin",
    );
    const { data } = await login({ username, password });
    const { user } = await signInWithCustomToken(auth, data.customToken);
    if (user.uid === `portal_${studentRecordId}`) return user;
    // The name matched a different record on the server.
    await signOut(auth);
  } catch (e) {
    console.warn("[STUDENT_AUTH] permanent account unavailable, using a temporary one", e);
  }
  return null;
}

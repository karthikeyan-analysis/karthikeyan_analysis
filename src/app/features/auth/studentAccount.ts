import { signInWithCustomToken, type User } from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { auth, functions } from "../../../config/firebase";

/**
 * A username student's own permanent account (`portal_<studentDocId>`), so
 * test results and worksheets stay attached across sign-ins and devices.
 */
export const isPortalAccount = (uid: string) => uid.startsWith("portal_");

export type PortalLoginResult =
  | { success: true; user: User; studentRecordId: string }
  | { success: false; error: string };

/**
 * Authenticates a student via the `studentPortalLogin` Cloud Function, which
 * verifies the scrypt password hash (or legacy plaintext until migrated),
 * enforces pending/rejected/inactive status, and returns a custom auth token.
 */
export async function signInStudentWithServer(
  username: string,
  password: string,
): Promise<PortalLoginResult> {
  try {
    const login = httpsCallable<
      { username: string; password: string },
      { customToken: string; studentRecordId: string }
    >(functions, "studentPortalLogin");
    const { data } = await login({ username, password });
    const { user } = await signInWithCustomToken(auth, data.customToken);
    return {
      success: true,
      user,
      studentRecordId: data.studentRecordId || user.uid.replace(/^portal_/, ""),
    };
  } catch (err: any) {
    const message =
      err?.message ||
      "Invalid username or password.";
    return {
      success: false,
      error: message,
    };
  }
}

/** Kept for backward-compatible imports. */
export async function signInStudentAccount(
  studentRecordId: string,
  username: string,
  password: string,
): Promise<User | null> {
  const res = await signInStudentWithServer(username, password);
  if (res.success && res.user.uid === `portal_${studentRecordId}`) {
    return res.user;
  }
  return null;
}

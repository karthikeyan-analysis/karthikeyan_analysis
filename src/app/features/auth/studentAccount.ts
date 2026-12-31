import { signInWithCustomToken, type User } from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { auth, functions } from "../../../config/firebase";

/**
 * A username student's own permanent account (`portal_<studentDocId>`), so
 * test results and worksheets stay attached across sign-ins and devices.
 */
export const isPortalAccount = (uid: string) => uid.startsWith("portal_");

/** True for a temporary shared-batch login session (`temp_<sessionId>`). */
export const isTempBatchAccount = (uid: string) => uid.startsWith("temp_");

export type PortalLoginResult =
  | {
      success: true;
      sessionType: "student";
      user: User;
      studentRecordId: string;
    }
  | {
      success: true;
      sessionType: "temp";
      user: User;
      tempSessionId: string;
      tempBatchId: string;
      tempCredentialId: string;
      displayName: string;
      studentId: string;
    }
  | { success: false; error: string };

interface ServerLoginResponse {
  customToken: string;
  sessionType?: "student" | "temp";
  studentRecordId?: string;
  tempSessionId?: string;
  tempBatchId?: string;
  tempCredentialId?: string;
  displayName?: string;
  studentId?: string;
}

/**
 * Authenticates via `studentPortalLogin` Cloud Function, which handles:
 *   - Individual accounts (scrypt hash + legacy fallback + IP block/allow rules)
 *   - Pending/rejected enrollment application status
 *   - Temporary shared batch credentials (unique UID per login)
 */
export async function signInStudentWithServer(
  username: string,
  password: string,
): Promise<PortalLoginResult> {
  try {
    const login = httpsCallable<
      { username: string; password: string },
      ServerLoginResponse
    >(functions, "studentPortalLogin");
    const { data } = await login({ username, password });
    const { user } = await signInWithCustomToken(auth, data.customToken);

    if (data.sessionType === "temp" && data.tempSessionId && data.tempBatchId) {
      return {
        success: true,
        sessionType: "temp",
        user,
        tempSessionId: data.tempSessionId,
        tempBatchId: data.tempBatchId,
        tempCredentialId: data.tempCredentialId || "",
        displayName: data.displayName || "Student",
        studentId: data.studentId || "TEMP",
      };
    }

    return {
      success: true,
      sessionType: "student",
      user,
      studentRecordId: data.studentRecordId || user.uid.replace(/^portal_/, ""),
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Invalid username or password.",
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
  if (
    res.success &&
    res.sessionType === "student" &&
    res.user.uid === `portal_${studentRecordId}`
  ) {
    return res.user;
  }
  return null;
}

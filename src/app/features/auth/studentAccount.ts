import { signInWithCustomToken, type User } from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { auth, functions } from "../../../config/firebase";
import {
  clearDeviceBinding,
  getDeviceDetails,
  readDeviceBinding,
  saveDeviceBinding,
} from "./deviceLogin";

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
      /** True when this browser is now registered by a one-time login. */
      registeredDevice: boolean;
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
  /** Sent back by one-time logins only. */
  device?: { type: string; bindingId: string };
}

/**
 * Authenticates via `studentPortalLogin` Cloud Function, which handles:
 *   - Individual accounts (scrypt hash + legacy fallback + IP block/allow rules)
 *   - Pending/rejected enrollment application status
 *   - Temporary shared batch credentials (unique UID per login)
 *   - One-time logins, which register this browser to the student
 */
export async function signInStudentWithServer(
  username: string,
  password: string,
): Promise<PortalLoginResult> {
  try {
    const login = httpsCallable<
      { username: string; password: string; device: unknown },
      ServerLoginResponse
    >(functions, "studentPortalLogin");
    const { data } = await login({ username, password, device: getDeviceDetails() });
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

    const studentRecordId = data.studentRecordId || user.uid.replace(/^portal_/, "");
    if (data.device) {
      saveDeviceBinding({
        studentRecordId,
        bindingId: data.device.bindingId,
        name: data.displayName || "",
      });
    }
    return {
      success: true,
      sessionType: "student",
      user,
      studentRecordId,
      registeredDevice: !!data.device,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Invalid username or password.",
    };
  }
}

/** Signs a registered browser back in with its own key, without a password. */
export async function resumeRegisteredDevice(): Promise<
  { success: true; user: User } | { success: false; error: string }
> {
  const binding = readDeviceBinding();
  const device = getDeviceDetails();
  if (!binding || !device) {
    return { success: false, error: "This browser is not registered." };
  }
  try {
    const resume = httpsCallable<unknown, ServerLoginResponse>(functions, "studentPortalLogin");
    const { data } = await resume({
      resume: { studentRecordId: binding.studentRecordId, device },
    });
    const { user } = await signInWithCustomToken(auth, data.customToken);
    return { success: true, user };
  } catch (err: any) {
    // Only the server saying so forgets the device, never a bad connection.
    if (err?.details?.reason === "device_removed") clearDeviceBinding();
    return { success: false, error: err?.message || "Could not sign in. Try again." };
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

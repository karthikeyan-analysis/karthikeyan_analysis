/** Admin side of one-time student logins and registered devices. */
import { httpsCallable } from "firebase/functions";
import { functions } from "../../../config/firebase";

export type LoginDeviceType = "phone" | "web";

export interface RegisteredDevice {
  studentDocId: string;
  deviceType: LoginDeviceType;
  deviceName: string;
  registeredAtMs: number;
  registeredIp: string;
  lastIp: string;
  lastSeenAtMs: number;
}

export interface WaitingLogin {
  username: string;
  studentDocId: string;
  deviceType: LoginDeviceType;
  status: "unused" | "locked" | "expired";
  expiresAtMs: number;
  createdAtMs: number;
}

export interface DeviceLoginList {
  devices: RegisteredDevice[];
  codes: WaitingLogin[];
  /** Students whose own username and password are switched off. */
  passwordOff: string[];
}

export interface NewLogin {
  studentDocId: string;
  name: string;
  studentId: string;
  batchId: string;
  mobileNo: string;
  username: string;
  /** Returned once. Only its hash is stored. */
  password: string;
  deviceType: LoginDeviceType;
  expiresAtMs: number;
}

export interface CreateLoginsResult {
  items: NewLogin[];
  skipped: { studentDocId: string; name: string; reason: string }[];
}

/** The server accepts this many students in one call. */
const CHUNK = 100;

async function manage<T>(payload: Record<string, unknown>): Promise<T> {
  const fn = httpsCallable<Record<string, unknown>, T>(functions, "manageAccessSecurity", {
    timeout: 300_000,
  });
  return (await fn(payload)).data;
}

export const listDeviceLogins = () => manage<DeviceLoginList>({ action: "listDeviceLogins" });

export async function createOneTimeLogins(
  studentDocIds: string[],
  options: { deviceType: LoginDeviceType; validDays: number; turnOffPassword: boolean },
  onChunk: (result: CreateLoginsResult) => void,
): Promise<void> {
  for (let i = 0; i < studentDocIds.length; i += CHUNK) {
    onChunk(
      await manage<CreateLoginsResult>({
        action: "createOneTimeLogins",
        studentDocIds: studentDocIds.slice(i, i + CHUNK),
        ...options,
      }),
    );
  }
}

export const cancelOneTimeLogin = (username: string) =>
  manage({ action: "cancelOneTimeLogin", username });

export const removeStudentDevice = (studentDocId: string, deviceType: LoginDeviceType) =>
  manage({ action: "removeStudentDevice", studentDocId, deviceType });

export const setStudentPasswordLogin = (studentDocId: string, enabled: boolean) =>
  manage({ action: "setStudentPasswordLogin", studentDocId, enabled });

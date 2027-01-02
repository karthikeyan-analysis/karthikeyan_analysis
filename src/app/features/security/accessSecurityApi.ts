import { httpsCallable } from "firebase/functions";
import { functions } from "../../../config/firebase";
import { getDeviceDetails, readDeviceBinding } from "../auth/deviceLogin";

export type IpMode = "off" | "blocklist" | "allowlist";

export interface KnownIpEntry {
  ip: string;
  at: string;
  source: "login" | "google" | "session" | "temp_login";
}

export interface StudentSecurityData {
  studentDocId: string;
  ipMode: IpMode;
  blockedIps: string[];
  allowedIps: string[];
  note: string;
  lastIp: string;
  lastIpAt: string;
  knownIps: KnownIpEntry[];
  forceLogoutAtMs: number;
  updatedAt: string;
  updatedBy: string;
}

export interface StudentSecuritySummary {
  ipMode: IpMode;
  blockedCount: number;
  allowedCount: number;
  lastIp: string;
  lastIpAt: string;
}

export interface TempBatchSessionItem {
  id: string;
  uid: string;
  displayName: string;
  loginIp: string;
  userAgent: string;
  status: "active" | "revoked" | "kicked" | string;
  createdAtIso: string;
  lastSeenAtIso: string;
  revokedAtIso?: string;
}

export interface TempBatchCredentialItem {
  id: string;
  batchId: string;
  batchName: string;
  label: string;
  username: string;
  status: "active" | "revoked" | "expired";
  rawStatus: string;
  maxLogins: number;
  loginCount: number;
  activeSessionCount: number;
  expiresAtMs: number;
  blockedIps: string[];
  revokeMode?: string;
  sessionsRevokedAtMs: number;
  createdAtIso: string;
  createdBy: string;
  revokedAtIso?: string;
  revokedBy?: string;
  sessions: TempBatchSessionItem[];
}

export interface CreatedTempCredential {
  id: string;
  batchId: string;
  batchName: string;
  label: string;
  username: string;
  password: string; // Returned once at creation only
  maxLogins: number;
  expiresAtMs: number;
  createdAtIso: string;
}

export interface SecurityAuditLogItem {
  id: string;
  type: string;
  actor?: string;
  atIso: string;
  ip?: string;
  studentDocId?: string;
  studentName?: string;
  username?: string;
  batchId?: string;
  reason?: string;
  mode?: string;
  loggedOutCount?: number;
  alsoBlockIp?: boolean;
  forceLogout?: boolean;
}

async function callManage<T>(payload: Record<string, unknown>): Promise<T> {
  const fn = httpsCallable<Record<string, unknown>, T>(
    functions,
    "manageAccessSecurity",
  );
  const { data } = await fn(payload);
  return data;
}

export async function getStudentSecurity(
  studentDocId: string,
): Promise<StudentSecurityData> {
  return await callManage<StudentSecurityData>({
    action: "getStudentSecurity",
    studentDocId,
  });
}

export async function listStudentSecuritySummary(): Promise<
  Record<string, StudentSecuritySummary>
> {
  const res = await callManage<{ items: Record<string, StudentSecuritySummary> }>({
    action: "listStudentSecuritySummary",
  });
  return res.items || {};
}

export async function updateStudentIpPolicy(params: {
  studentDocId: string;
  ipMode: IpMode;
  blockedIps: string[];
  allowedIps: string[];
  note: string;
  forceLogout: boolean;
}): Promise<{
  studentDocId: string;
  ipMode: IpMode;
  blockedIps: string[];
  allowedIps: string[];
  note: string;
  revokedCount: number;
}> {
  return await callManage({
    action: "updateStudentIpPolicy",
    ...params,
  });
}

export async function quickBlockStudentIp(params: {
  studentDocId: string;
  ip: string;
  forceLogout?: boolean;
}): Promise<{
  studentDocId: string;
  ipMode: IpMode;
  blockedIps: string[];
  revokedCount: number;
}> {
  return await callManage({
    action: "quickBlockStudentIp",
    ...params,
  });
}

export async function forceLogoutStudent(
  studentDocId: string,
): Promise<{ studentDocId: string; revokedCount: number }> {
  return await callManage({
    action: "forceLogoutStudent",
    studentDocId,
  });
}

export async function listTempCredentials(
  batchId?: string,
): Promise<TempBatchCredentialItem[]> {
  const res = await callManage<{ items: TempBatchCredentialItem[] }>({
    action: "listTempCredentials",
    batchId: batchId || "all",
  });
  return res.items || [];
}

export async function createTempCredential(params: {
  batchId: string;
  label?: string;
  username?: string;
  maxLogins?: number;
  expiresInMinutes?: number;
}): Promise<CreatedTempCredential> {
  return await callManage<CreatedTempCredential>({
    action: "createTempCredential",
    ...params,
  });
}

export async function revokeTempCredential(params: {
  credentialId: string;
  mode: "keep_sessions" | "logout_sessions";
}): Promise<{
  credentialId: string;
  status: "revoked";
  mode: "keep_sessions" | "logout_sessions";
  loggedOutCount: number;
}> {
  return await callManage({
    action: "revokeTempCredential",
    ...params,
  });
}

export async function kickTempSession(params: {
  sessionId: string;
  blockIp?: boolean;
}): Promise<{ sessionId: string; status: "kicked"; blockedIp: string }> {
  return await callManage({
    action: "kickTempSession",
    ...params,
  });
}

export async function listSecurityLogs(
  limit = 40,
): Promise<SecurityAuditLogItem[]> {
  const res = await callManage<{ items: SecurityAuditLogItem[] }>({
    action: "listSecurityLogs",
    limit,
  });
  return res.items || [];
}

export async function verifyStudentAccessOnServer(params?: {
  source?: "google" | "session";
  studentRecordId?: string;
}): Promise<{
  allowed: boolean;
  reason?: string;
  ip?: string;
  message?: string;
  isTempBatchUser?: boolean;
}> {
  const fn = httpsCallable<
    { source?: string; studentRecordId?: string; device?: unknown },
    {
      allowed: boolean;
      reason?: string;
      ip?: string;
      message?: string;
      isTempBatchUser?: boolean;
    }
  >(functions, "verifyStudentAccess");
  const { data } = await fn({
    source: params?.source || "session",
    studentRecordId: params?.studentRecordId,
    // Only the registered browser of this student proves itself with its key.
    ...(params?.studentRecordId &&
    readDeviceBinding()?.studentRecordId === params.studentRecordId
      ? { device: getDeviceDetails() }
      : {}),
  });
  return data;
}

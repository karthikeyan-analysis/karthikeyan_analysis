import * as net from "node:net";
import type { IncomingMessage } from "node:http";
import { FieldValue } from "firebase-admin/firestore";

export type IpMode = "off" | "blocklist" | "allowlist";

export interface KnownIpEntry {
  ip: string;
  at: string;
  source: "login" | "google" | "session" | "temp_login";
}

export interface StudentSecurityPolicy {
  studentDocId?: string;
  ipMode?: IpMode;
  blockedIps?: string[];
  allowedIps?: string[];
  note?: string;
  lastIp?: string;
  lastIpAt?: string;
  knownIps?: KnownIpEntry[];
  forceLogoutAtMs?: number;
  updatedAt?: string;
  updatedBy?: string;
}

/** Normalize IP strings (strip IPv6-mapped IPv4 prefix, lowercase, trim). */
export function normalizeIp(raw?: string | null): string {
  let ip = String(raw || "").trim().toLowerCase();
  if (!ip) return "";
  // Handle IPv6-mapped IPv4 like "::ffff:192.168.1.5"
  if (ip.startsWith("::ffff:")) {
    const tail = ip.slice(7);
    if (net.isIPv4(tail)) ip = tail;
  }
  // Handle bracketed IPv6 like "[::1]:1234"
  if (ip.startsWith("[")) {
    const end = ip.indexOf("]");
    if (end > 1) ip = ip.slice(1, end);
  }
  return ip;
}

/** Extract the caller's client IP from a Firebase v2 / Express rawRequest. */
export function extractClientIp(rawRequest?: IncomingMessage & { ip?: string }): string {
  if (!rawRequest) return "";

  const headerCandidates = [
    "x-forwarded-for",
    "x-appengine-user-ip",
    "cf-connecting-ip",
    "fastly-client-ip",
    "x-real-ip",
    "x-client-ip",
  ];
  for (const name of headerCandidates) {
    const val = rawRequest.headers?.[name];
    const raw = Array.isArray(val) ? val[0] : val;
    if (typeof raw === "string" && raw.trim()) {
      const first = normalizeIp(raw.split(",")[0]);
      if (first && net.isIP(first)) return first;
    }
  }

  const reqIp = normalizeIp(rawRequest.ip);
  if (reqIp && net.isIP(reqIp)) return reqIp;

  const sockIp = normalizeIp(
    rawRequest.socket?.remoteAddress ||
      (rawRequest as { connection?: { remoteAddress?: string } }).connection?.remoteAddress,
  );
  if (sockIp && net.isIP(sockIp)) return sockIp;

  return "";
}

/** Convert an IPv4 string to an unsigned 32-bit integer, or null if invalid. */
function ipv4ToInt(ip: string): number | null {
  if (!net.isIPv4(ip)) return null;
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return (
    ((parts[0] << 24) >>> 0) +
    ((parts[1] << 16) >>> 0) +
    ((parts[2] << 8) >>> 0) +
    (parts[3] >>> 0)
  );
}

/** Validate an exact IPv4/IPv6 address or IPv4 CIDR block (e.g. 203.0.113.0/24). */
export function isValidIpOrCidr(raw: string): boolean {
  const entry = normalizeIp(raw);
  if (!entry) return false;
  if (entry.includes("/")) {
    const [base, prefixStr, extra] = entry.split("/");
    if (extra !== undefined) return false;
    if (!net.isIPv4(base)) return false;
    if (!/^\d{1,2}$/.test(prefixStr)) return false;
    const prefix = Number(prefixStr);
    return prefix >= 0 && prefix <= 32;
  }
  return net.isIP(entry) !== 0;
}

/** Returns true when clientIp matches an exact IP or IPv4 CIDR rule. */
export function ipMatchesRule(clientIpRaw: string, ruleRaw: string): boolean {
  const clientIp = normalizeIp(clientIpRaw);
  const rule = normalizeIp(ruleRaw);
  if (!clientIp || !rule) return false;
  if (clientIp === rule) return true;

  if (rule.includes("/")) {
    const [base, prefixStr] = rule.split("/");
    const prefix = Number(prefixStr);
    const clientInt = ipv4ToInt(clientIp);
    const baseInt = ipv4ToInt(base);
    if (clientInt === null || baseInt === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
      return false;
    }
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (clientInt & mask) === (baseInt & mask);
  }

  return false;
}

/** Evaluate a student's IP policy against the current server-observed IP. */
export function evaluateIpPolicy(
  clientIpRaw: string,
  policy?: StudentSecurityPolicy | null,
): { allowed: boolean; reason?: "blocked_ip" | "not_in_allowlist"; matchedRule?: string; message?: string } {
  if (!policy) return { allowed: true };
  const mode: IpMode = policy.ipMode || "off";
  if (mode === "off") return { allowed: true };

  const clientIp = normalizeIp(clientIpRaw);
  const blockedIps = Array.isArray(policy.blockedIps) ? policy.blockedIps : [];
  const allowedIps = Array.isArray(policy.allowedIps) ? policy.allowedIps : [];

  for (const rule of blockedIps) {
    if (clientIp && ipMatchesRule(clientIp, rule)) {
      return {
        allowed: false,
        reason: "blocked_ip",
        matchedRule: rule,
        message: "Access from your IP address is blocked by the administrator.",
      };
    }
  }

  if (mode === "allowlist" && allowedIps.length > 0) {
    const isAllowed = clientIp ? allowedIps.some((rule) => ipMatchesRule(clientIp, rule)) : false;
    if (!isAllowed) {
      return {
        allowed: false,
        reason: "not_in_allowlist",
        message: "Access is restricted to approved IP addresses only. Contact your administrator.",
      };
    }
  }

  return { allowed: true };
}

/** Record the student's observed IP in server/admin-only `studentSecurity/{studentDocId}`. */
export async function recordStudentIpEvent(
  db: FirebaseFirestore.Firestore,
  studentDocId: string,
  rawIp: string,
  source: KnownIpEntry["source"],
): Promise<void> {
  const ip = normalizeIp(rawIp);
  if (!studentDocId || !ip) return;

  const ref = db.collection("studentSecurity").doc(studentDocId);
  const nowIso = new Date().toISOString();
  const snap = await ref.get();
  const existing = (snap.data() || {}) as StudentSecurityPolicy;
  const history = Array.isArray(existing.knownIps) ? existing.knownIps : [];

  // Dedupe repeated identical IP within 5 minutes to avoid noisy writes.
  const latest = history[0];
  const shouldPrepend =
    !latest ||
    latest.ip !== ip ||
    latest.source !== source ||
    Date.now() - new Date(latest.at).getTime() > 5 * 60 * 1000;

  const nextHistory = shouldPrepend
    ? [{ ip, at: nowIso, source }, ...history].slice(0, 15)
    : history;

  await ref.set(
    {
      studentDocId,
      lastIp: ip,
      lastIpAt: nowIso,
      knownIps: nextHistory,
      ...(snap.exists ? {} : { ipMode: "off", blockedIps: [], allowedIps: [] }),
    },
    { merge: true },
  );
}

/** Write an entry to `securityAuditLogs` (never throws to avoid breaking login flow). */
export async function writeSecurityAuditLog(
  db: FirebaseFirestore.Firestore,
  entry: Record<string, unknown>,
): Promise<void> {
  try {
    await db.collection("securityAuditLogs").add({
      ...entry,
      atIso: new Date().toISOString(),
      atServer: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.warn("[SECURITY_AUDIT] Failed to write log:", err);
  }
}

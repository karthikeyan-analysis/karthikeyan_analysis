# Access Control Design: IP Blocking & Temporary Shared Batch Credentials

This document summarizes the backend architecture, Firestore schema, session persistence policy, and admin UI controls.

## Consolidated Cloud Functions (Quota-Friendly)
To minimize Cloud Run CPU quota usage in `us-central1`, both features share **only 2 new Cloud Functions** plus upgrades to the existing `studentPortalLogin`:
1. **`studentPortalLogin`** — extracts verified server-side client IP (`x-forwarded-for`), checks `studentSecurity/{studentDocId}` before issuing tokens, records login IP history, and seamlessly authenticates temporary shared batch credentials (minting a **unique Firebase Auth UID per login**: `temp_<sessionId>`).
2. **`manageAccessSecurity`** (full admin only) — handles `getStudentSecurity`, `listStudentSecuritySummary`, `updateStudentIpPolicy`, `quickBlockStudentIp`, `forceLogoutStudent`, `listTempCredentials`, `createTempCredential`, `revokeTempCredential`, `kickTempSession`, and `listSecurityLogs`.
3. **`verifyStudentAccess`** (signed-in students) — enforces IP blocking/allowlisting on Google Sign-In and session resume, records IP history, and validates temporary batch session status.

## Firestore Schema
- **`studentSecurity/{studentDocId}`** *(Admin read/write only; IP data kept off publicly readable `students` collection)*:
  - `ipMode`: `"off" | "blocklist" | "allowlist"`
  - `blockedIps`: `string[]` (exact IPv4/IPv6 or IPv4 CIDR e.g. `203.0.113.0/24`)
  - `allowedIps`: `string[]` (enforced when `ipMode === "allowlist"` and non-empty)
  - `note`, `lastIp`, `lastIpAt`, `knownIps` (last 15 events), `forceLogoutAtMs`, `updatedAt`, `updatedBy`
- **`tempBatchCredentials/{credentialId}`** *(Server-only: `allow read, write: if false`)*:
  - `batchId`, `batchName`, `label`, `username` (reserved in `usernames/{username}`), `passwordHash` (`scrypt` — never plaintext)
  - `status`: `"active" | "revoked"`, `maxLogins` (`0` = unlimited), `loginCount`, `expiresAtMs` (`0` = manual revoke only)
  - `blockedIps`, `sessionsRevokedAtMs`, `revokeMode`, `createdAtIso`, `createdBy`, `revokedAtIso`, `revokedBy`
- **`tempBatchSessions/{sessionId}`** *(Owner `get` only for instant revoke/kick listener; admin `read`; server writes only)*:
  - `credentialId`, `batchId`, `batchName`, `uid` (`temp_<sessionId>`), `displayName`, `studentId`
  - `loginIp`, `lastIp`, `userAgent`, `status` (`"active" | "revoked" | "kicked"`), `createdAtMs`, `createdAtIso`, `lastSeenAtIso`, `revokedAtIso`
- **`securityAuditLogs/{logId}`** *(Admin read only; server writes only)*:
  - Tracks IP policy edits, blocked attempts, forced logouts, credential creation/revocation, temp logins, and kicked sessions.

## Session Persistence When Revoking Temporary Credentials
Both behaviors are supported directly in the admin UI:
1. **Default — Revoke (Keep Active Students Logged In)** (`mode: "keep_sessions"`):
   - Blocks **all new logins** with the shared username/password immediately on the server.
   - Already-logged-in students stay active using their individual Firebase Auth session token (`temp_<sessionId>`).
   - **No reusable password is stored on student devices.** If a student logs out, clears app data, or switches phones, they cannot reuse the revoked credentials; re-authentication requires newly admin-generated credentials (or an individual approved student account).
2. **Optional — Revoke & Log Out All Active Sessions** (`mode: "logout_sessions"`):
   - Blocks new logins **and** revokes refresh tokens for every active session UID while setting `tempBatchSessions/{sessionId}.status = "revoked"`.
   - Real-time `onSnapshot` listeners on both web and Android immediately sign affected students out.
   - Admins can also trigger **Force Logout All** after a keep-active revoke, or click **Kick** (with optional **Block IP**) on any individual session.

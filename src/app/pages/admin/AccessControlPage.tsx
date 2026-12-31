import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useData } from "../../context/DataContext";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Badge } from "../../components/ui/badge";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table";
import {
  Shield,
  ShieldAlert,
  KeyRound,
  Copy,
  CheckCheck,
  RefreshCw,
  Ban,
  LogOut,
  Users,
  ChevronDown,
  ChevronUp,
  Search,
  History,
  Info,
  Loader2,
  UserX,
} from "lucide-react";
import {
  createTempCredential,
  kickTempSession,
  listSecurityLogs,
  listStudentSecuritySummary,
  listTempCredentials,
  revokeTempCredential,
  type CreatedTempCredential,
  type SecurityAuditLogItem,
  type StudentSecuritySummary,
  type TempBatchCredentialItem,
} from "../../features/security/accessSecurityApi";
import { StudentIpSecurityDialog } from "../../components/security/StudentIpSecurityDialog";

export default function AccessControlPage() {
  const { batches, students } = useData();

  const [tab, setTab] = useState("temp");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Temporary batch credentials state
  const [credentials, setCredentials] = useState<TempBatchCredentialItem[]>([]);
  const [expandedCredId, setExpandedCredId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [label, setLabel] = useState("");
  const [customUsername, setCustomUsername] = useState("");
  const [maxLogins, setMaxLogins] = useState("10");
  const [expiresInMinutes, setExpiresInMinutes] = useState("0");
  const [newlyCreated, setNewlyCreated] = useState<CreatedTempCredential | null>(null);
  const [copiedNew, setCopiedNew] = useState(false);
  const [busyCredId, setBusyCredId] = useState<string | null>(null);

  // Student IP security state
  const [securityMap, setSecurityMap] = useState<Record<string, StudentSecuritySummary>>({});
  const [studentSearch, setStudentSearch] = useState("");
  const [editingStudent, setEditingStudent] = useState<{
    id: string;
    name: string;
    studentId?: string;
    email?: string;
  } | null>(null);

  // Audit logs state
  const [logs, setLogs] = useState<SecurityAuditLogItem[]>([]);

  useEffect(() => {
    if (!batchId && batches.length > 0) setBatchId(batches[0].id);
  }, [batches, batchId]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [creds, sec, audit] = await Promise.all([
        listTempCredentials(),
        listStudentSecuritySummary(),
        listSecurityLogs(50),
      ]);
      setCredentials(creds);
      setSecurityMap(sec);
      setLogs(audit);
    } catch (err: any) {
      setError(err?.message || "Failed to load access control data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchId) {
      setError("Please select a batch.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await createTempCredential({
        batchId,
        label: label.trim() || undefined,
        username: customUsername.trim() || undefined,
        maxLogins: Number(maxLogins) || 0,
        expiresInMinutes: Number(expiresInMinutes) || 0,
      });
      setNewlyCreated(res);
      setCopiedNew(false);
      setLabel("");
      setCustomUsername("");
      await loadAll();
    } catch (err: any) {
      setError(err?.message || "Failed to create temporary credentials.");
    } finally {
      setCreating(false);
    }
  };

  const handleCopyNew = () => {
    if (!newlyCreated) return;
    const expiryNote = newlyCreated.expiresAtMs
      ? `Valid until: ${new Date(newlyCreated.expiresAtMs).toLocaleString()}`
      : "Valid until revoked by admin";
    const text = `Temporary Batch Login (${newlyCreated.batchName})\nUsername: ${newlyCreated.username}\nPassword: ${newlyCreated.password}\n${expiryNote}\n(Please log in now — credentials will be revoked right after everyone joins.)`;
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedNew(true);
    setTimeout(() => setCopiedNew(false), 2500);
  };

  const handleRevoke = async (
    cred: TempBatchCredentialItem,
    mode: "keep_sessions" | "logout_sessions",
  ) => {
    const prompt =
      mode === "keep_sessions"
        ? `Revoke "${cred.username}" and KEEP already logged-in students active?\n\nNew logins will be blocked immediately. Existing students stay logged in until they log out.`
        : `Revoke "${cred.username}" AND FORCE LOG OUT all ${cred.activeSessionCount} active session(s)?\n\nNew logins will be blocked and active students will be signed out immediately.`;
    if (!window.confirm(prompt)) return;

    setBusyCredId(cred.id);
    setError(null);
    try {
      await revokeTempCredential({ credentialId: cred.id, mode });
      await loadAll();
    } catch (err: any) {
      setError(err?.message || "Failed to revoke credentials.");
    } finally {
      setBusyCredId(null);
    }
  };

  const handleKick = async (sessionId: string, blockIp: boolean) => {
    const msg = blockIp
      ? "Kick this session immediately AND block its IP on this credential?"
      : "Kick this temporary session immediately?";
    if (!window.confirm(msg)) return;
    setError(null);
    try {
      await kickTempSession({ sessionId, blockIp });
      await loadAll();
    } catch (err: any) {
      setError(err?.message || "Failed to kick session.");
    }
  };

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students
      .filter((s) => {
        if (!q) return true;
        const sec = securityMap[s.id];
        return (
          (s.name || "").toLowerCase().includes(q) ||
          (s.studentId || "").toLowerCase().includes(q) ||
          (s.email || "").toLowerCase().includes(q) ||
          (sec?.lastIp || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const sa = securityMap[a.id];
        const sb = securityMap[b.id];
        const aRestricted = sa && sa.ipMode !== "off" ? 1 : 0;
        const bRestricted = sb && sb.ipMode !== "off" ? 1 : 0;
        if (bRestricted !== aRestricted) return bRestricted - aRestricted;
        return (a.name || "").localeCompare(b.name || "");
      });
  }, [students, securityMap, studentSearch]);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 flex items-center gap-2.5">
            <Shield className="w-7 h-7 text-indigo-600" />
            Access Control &amp; Security
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage per-student IP blocking and generate revocable temporary shared logins for live batch onboarding.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={loadAll}
          disabled={loading}
          className="gap-1.5"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab} className="space-y-5">
        <TabsList className="grid grid-cols-3 w-full max-w-xl">
          <TabsTrigger value="temp" className="gap-1.5 text-xs sm:text-sm">
            <KeyRound className="w-4 h-4" /> Temp Batch Logins
          </TabsTrigger>
          <TabsTrigger value="ip" className="gap-1.5 text-xs sm:text-sm">
            <ShieldAlert className="w-4 h-4" /> Student IP Rules
          </TabsTrigger>
          <TabsTrigger value="logs" className="gap-1.5 text-xs sm:text-sm">
            <History className="w-4 h-4" /> Audit Log
          </TabsTrigger>
        </TabsList>

        {/* ── TAB 1: TEMPORARY SHARED BATCH CREDENTIALS ── */}
        <TabsContent value="temp" className="space-y-6">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 flex items-start gap-3 text-xs text-indigo-950">
            <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">How session persistence works on revoke</p>
              <p>
                Each student who logs in with a temporary credential gets their{" "}
                <strong>own unique Firebase Auth session</strong> (no shared UID) and{" "}
                <strong>the password is never stored on their device</strong>. Clicking{" "}
                <strong>Revoke (Keep Logged In)</strong> blocks all new logins immediately while
                keeping already-logged-in students active — if they log out or reinstall, they must
                request fresh credentials. Clicking <strong>Revoke &amp; Log Out All</strong>{" "}
                additionally ends every active session right away in real time.
              </p>
            </div>
          </div>

          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-600" />
                Generate Temporary Shared Credentials
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={handleCreate}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
              >
                <div className="space-y-1">
                  <Label className="text-xs">Batch *</Label>
                  <select
                    value={batchId}
                    onChange={(e) => setBatchId(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md text-sm"
                    required
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Session Label</Label>
                  <Input
                    placeholder="e.g. Live Meet — 31 Dec"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Custom Username (optional)</Label>
                  <Input
                    placeholder="Auto-generated if blank"
                    value={customUsername}
                    onChange={(e) => setCustomUsername(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Max Logins</Label>
                    <Input
                      type="number"
                      min={0}
                      placeholder="0 = no cap"
                      value={maxLogins}
                      onChange={(e) => setMaxLogins(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Auto-Expire</Label>
                    <select
                      value={expiresInMinutes}
                      onChange={(e) => setExpiresInMinutes(e.target.value)}
                      className="w-full px-2 py-2 bg-white border border-slate-300 rounded-md text-xs"
                    >
                      <option value="0">Manual</option>
                      <option value="15">15 min</option>
                      <option value="30">30 min</option>
                      <option value="60">60 min</option>
                      <option value="120">2 hrs</option>
                    </select>
                  </div>
                </div>
                <Button
                  type="submit"
                  disabled={creating || batches.length === 0}
                  className="bg-emerald-700 hover:bg-emerald-800 text-white"
                >
                  {creating ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    "Generate Login"
                  )}
                </Button>
              </form>

              {newlyCreated && (
                <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                        Share Now — Shown Once (Stored Hashed)
                      </p>
                      <p className="text-xs text-emerald-900">
                        {newlyCreated.label} · {newlyCreated.batchName}
                        {newlyCreated.maxLogins > 0
                          ? ` · Max ${newlyCreated.maxLogins} logins`
                          : ""}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleCopyNew}
                        className="bg-white border-emerald-300 text-emerald-800 gap-1.5"
                      >
                        {copiedNew ? (
                          <>
                            <CheckCheck className="w-3.5 h-3.5" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> Copy Share Message
                          </>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setNewlyCreated(null)}
                        className="text-slate-600"
                      >
                        Dismiss
                      </Button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    <div className="bg-white rounded-lg border border-emerald-200 p-3">
                      <span className="text-[11px] text-slate-500 block">
                        Username
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {newlyCreated.username}
                      </span>
                    </div>
                    <div className="bg-white rounded-lg border border-emerald-200 p-3">
                      <span className="text-[11px] text-slate-500 block">
                        Password
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {newlyCreated.password}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold">
                Temporary Credentials ({credentials.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {credentials.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">
                  No temporary credentials generated yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {credentials.map((cred) => {
                    const expanded = expandedCredId === cred.id;
                    const busy = busyCredId === cred.id;
                    return (
                      <div
                        key={cred.id}
                        className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                      >
                        <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-slate-900 text-sm">
                                {cred.username}
                              </span>
                              <Badge
                                className={
                                  cred.status === "active"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : cred.status === "expired"
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-rose-100 text-rose-800"
                                }
                              >
                                {cred.status.toUpperCase()}
                              </Badge>
                              <Badge variant="outline">{cred.batchName}</Badge>
                              {cred.revokeMode && (
                                <span className="text-[11px] text-slate-500">
                                  ({cred.revokeMode === "logout_sessions"
                                    ? "all sessions ended"
                                    : "new logins blocked; existing kept"})
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600">
                              {cred.label} ·{" "}
                              <strong>
                                {cred.loginCount}
                                {cred.maxLogins > 0 ? ` / ${cred.maxLogins}` : ""} joined
                              </strong>{" "}
                              · {cred.activeSessionCount} active · Created{" "}
                              {new Date(cred.createdAtIso).toLocaleString()}
                              {cred.expiresAtMs > 0
                                ? ` · Expires ${new Date(cred.expiresAtMs).toLocaleTimeString()}`
                                : ""}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {cred.status === "active" && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => handleRevoke(cred, "keep_sessions")}
                                  className="text-amber-700 border-amber-300 hover:bg-amber-50 text-xs gap-1"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  Revoke (Keep Logged In)
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => handleRevoke(cred, "logout_sessions")}
                                  className="text-rose-700 border-rose-300 hover:bg-rose-50 text-xs gap-1"
                                >
                                  <LogOut className="w-3.5 h-3.5" />
                                  Revoke &amp; Log Out All
                                </Button>
                              </>
                            )}
                            {cred.status !== "active" && cred.activeSessionCount > 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => handleRevoke(cred, "logout_sessions")}
                                className="text-rose-700 border-rose-300 hover:bg-rose-50 text-xs gap-1"
                              >
                                <LogOut className="w-3.5 h-3.5" />
                                Force Logout All ({cred.activeSessionCount})
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setExpandedCredId(expanded ? null : cred.id)
                              }
                              className="text-xs gap-1"
                            >
                              Sessions ({cred.sessions.length})
                              {expanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </Button>
                          </div>
                        </div>

                        {expanded && (
                          <div className="border-t border-slate-200 bg-slate-50/70 p-3 overflow-x-auto">
                            {cred.sessions.length === 0 ? (
                              <p className="text-xs text-slate-500 text-center py-3">
                                No students have signed in with this credential yet.
                              </p>
                            ) : (
                              <Table>
                                <TableHeader>
                                  <TableRow>
                                    <TableHead className="text-xs">Student</TableHead>
                                    <TableHead className="text-xs">IP Address</TableHead>
                                    <TableHead className="text-xs">Joined</TableHead>
                                    <TableHead className="text-xs">Status</TableHead>
                                    <TableHead className="text-xs text-right">
                                      Action
                                    </TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {cred.sessions.map((s) => (
                                    <TableRow key={s.id}>
                                      <TableCell className="text-xs font-medium">
                                        {s.displayName}
                                        <span className="block text-[10px] text-slate-400 truncate max-w-[200px]">
                                          {s.userAgent || "—"}
                                        </span>
                                      </TableCell>
                                      <TableCell className="text-xs font-mono">
                                        {s.loginIp || "—"}
                                      </TableCell>
                                      <TableCell className="text-xs">
                                        {s.createdAtIso
                                          ? new Date(s.createdAtIso).toLocaleString()
                                          : "—"}
                                      </TableCell>
                                      <TableCell>
                                        <Badge
                                          variant="outline"
                                          className={
                                            s.status === "active"
                                              ? "border-emerald-300 text-emerald-700 text-[10px]"
                                              : "border-rose-300 text-rose-700 text-[10px]"
                                          }
                                        >
                                          {s.status}
                                        </Badge>
                                      </TableCell>
                                      <TableCell className="text-right">
                                        {s.status === "active" && (
                                          <div className="flex justify-end gap-1.5">
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              onClick={() => handleKick(s.id, false)}
                                              className="h-7 text-[11px] gap-1"
                                            >
                                              <UserX className="w-3 h-3" /> Kick
                                            </Button>
                                            {s.loginIp && (
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() => handleKick(s.id, true)}
                                                className="h-7 text-[11px] text-rose-700 border-rose-200 hover:bg-rose-50"
                                              >
                                                Kick &amp; Block IP
                                              </Button>
                                            )}
                                          </div>
                                        )}
                                      </TableCell>
                                    </TableRow>
                                  ))}
                                </TableBody>
                              </Table>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── TAB 2: PER-STUDENT IP RULES ── */}
        <TabsContent value="ip" className="space-y-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle className="text-base font-bold">
                Individual Student IP Blocking &amp; Allowlisting
              </CardTitle>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder="Search student, email, or IP..."
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  className="pl-9 text-xs"
                />
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Student</TableHead>
                    <TableHead className="text-xs">Last IP</TableHead>
                    <TableHead className="text-xs">Mode</TableHead>
                    <TableHead className="text-xs">Blocked / Allowed</TableHead>
                    <TableHead className="text-xs text-right">Manage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredStudents.slice(0, 100).map((s) => {
                    const sec = securityMap[s.id];
                    const mode = sec?.ipMode || "off";
                    return (
                      <TableRow key={s.id}>
                        <TableCell>
                          <div className="text-xs font-bold text-slate-900">
                            {s.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {s.studentId} · {s.email}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs font-mono">
                          {sec?.lastIp || "—"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            className={
                              mode === "off"
                                ? "bg-slate-100 text-slate-700"
                                : mode === "blocklist"
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-amber-100 text-amber-800"
                            }
                          >
                            {mode === "off"
                              ? "Off"
                              : mode === "blocklist"
                                ? "Blocklist"
                                : "Allowlist"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          {sec?.blockedCount || 0} blocked / {sec?.allowedCount || 0} allowed
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setEditingStudent({
                                id: s.id,
                                name: s.name,
                                studentId: s.studentId,
                                email: s.email,
                              })
                            }
                            className="h-8 text-xs gap-1"
                          >
                            <Shield className="w-3.5 h-3.5" /> Manage IP
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── TAB 3: SECURITY AUDIT LOG ── */}
        <TabsContent value="logs">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold">
                Security Audit Log (Latest {logs.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {logs.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">
                  No security events logged yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Time</TableHead>
                      <TableHead className="text-xs">Event</TableHead>
                      <TableHead className="text-xs">Actor / Target</TableHead>
                      <TableHead className="text-xs">IP</TableHead>
                      <TableHead className="text-xs">Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {logs.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell className="text-xs whitespace-nowrap">
                          {l.atIso ? new Date(l.atIso).toLocaleString() : "—"}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px] font-mono">
                            {l.type}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          {l.actor || l.studentName || l.username || l.studentDocId || "—"}
                        </TableCell>
                        <TableCell className="text-xs font-mono">
                          {l.ip || "—"}
                        </TableCell>
                        <TableCell className="text-[11px] text-slate-500">
                          {l.reason ||
                            l.mode ||
                            (l.alsoBlockIp ? "blocked IP" : "") ||
                            (l.forceLogout ? "force logout" : "") ||
                            "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {editingStudent && (
        <StudentIpSecurityDialog
          student={editingStudent}
          open={!!editingStudent}
          onClose={() => setEditingStudent(null)}
          onSaved={loadAll}
        />
      )}
    </div>
  );
}

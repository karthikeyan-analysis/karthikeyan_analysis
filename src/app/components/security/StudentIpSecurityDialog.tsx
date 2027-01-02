import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Badge } from "../ui/badge";
import {
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  LogOut,
  Globe,
} from "lucide-react";
import {
  forceLogoutStudent,
  getStudentSecurity,
  updateStudentIpPolicy,
  type IpMode,
  type KnownIpEntry,
} from "../../features/security/accessSecurityApi";

interface StudentIpSecurityDialogProps {
  student: { id: string; name: string; studentId?: string; email?: string };
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

export function StudentIpSecurityDialog({
  student,
  open,
  onClose,
  onSaved,
}: StudentIpSecurityDialogProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [ipMode, setIpMode] = useState<IpMode>("off");
  const [blockedIps, setBlockedIps] = useState<string[]>([]);
  const [allowedIps, setAllowedIps] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [lastIp, setLastIp] = useState("");
  const [lastIpAt, setLastIpAt] = useState("");
  const [knownIps, setKnownIps] = useState<KnownIpEntry[]>([]);
  const [newBlockIp, setNewBlockIp] = useState("");
  const [newAllowIp, setNewAllowIp] = useState("");
  const [forceLogoutOnSave, setForceLogoutOnSave] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMessage(null);
    getStudentSecurity(student.id)
      .then((data) => {
        if (cancelled) return;
        setIpMode(data.ipMode || "off");
        setBlockedIps(data.blockedIps || []);
        setAllowedIps(data.allowedIps || []);
        setNote(data.note || "");
        setLastIp(data.lastIp || "");
        setLastIpAt(data.lastIpAt || "");
        setKnownIps(data.knownIps || []);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || "Failed to load IP security settings.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, student.id]);

  const addBlocked = (raw: string) => {
    const ip = raw.trim().toLowerCase();
    if (!ip) return;
    setBlockedIps((prev) => Array.from(new Set([...prev, ip])));
    if (ipMode === "off") setIpMode("blocklist");
    setNewBlockIp("");
  };

  const addAllowed = (raw: string) => {
    const ip = raw.trim().toLowerCase();
    if (!ip) return;
    setAllowedIps((prev) => Array.from(new Set([...prev, ip])));
    setIpMode("allowlist");
    setNewAllowIp("");
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await updateStudentIpPolicy({
        studentDocId: student.id,
        ipMode,
        blockedIps,
        allowedIps,
        note,
        forceLogout: forceLogoutOnSave,
      });
      setBlockedIps(res.blockedIps);
      setAllowedIps(res.allowedIps);
      setIpMode(res.ipMode);
      setMessage(
        forceLogoutOnSave
          ? `Saved. Active sessions signed out (${res.revokedCount} token group(s) revoked).`
          : "IP access rules saved.",
      );
      setForceLogoutOnSave(false);
      onSaved?.();
    } catch (err: any) {
      setError(err?.message || "Failed to save IP rules.");
    } finally {
      setSaving(false);
    }
  };

  const handleForceLogout = async () => {
    if (!window.confirm(`Force sign out ${student.name} everywhere? Their registered phone and computer are removed too, so they need a new one-time login.`)) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await forceLogoutStudent(student.id);
      setMessage("All sessions revoked and registered devices removed.");
    } catch (err: any) {
      setError(err?.message || "Failed to force sign out.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {ipMode === "off" ? (
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-rose-600" />
            )}
            IP Access Control — {student.name}
          </DialogTitle>
          <DialogDescription>
            {student.studentId || "Student"} {student.email ? `· ${student.email}` : ""}. Rules
            are enforced server-side on web and app login/session checks. Supports exact IPv4,
            IPv6, or IPv4 CIDR (e.g. <code>203.0.113.0/24</code>).
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading security settings...
          </div>
        ) : (
          <div className="space-y-4 py-1 text-sm">
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}
            {message && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                {message}
              </div>
            )}

            {/* Mode selector */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                IP Restriction Mode
              </Label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "off", label: "Off (Allow All)" },
                    { id: "blocklist", label: "Blocklist" },
                    { id: "allowlist", label: "Allowlist Only" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setIpMode(opt.id)}
                    className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                      ipMode === opt.id
                        ? opt.id === "off"
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                          : "border-rose-600 bg-rose-50 text-rose-800"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Recent / Known IPs */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-slate-500" />
                  Observed Login IPs
                </span>
                {lastIp && (
                  <span className="text-[11px] font-mono text-slate-600">
                    Latest: {lastIp}{" "}
                    {lastIpAt ? `(${new Date(lastIpAt).toLocaleString()})` : ""}
                  </span>
                )}
              </div>
              {knownIps.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No IP addresses recorded yet. IPs are logged automatically on login/session check.
                </p>
              ) : (
                <div className="max-h-32 overflow-y-auto divide-y divide-slate-200 bg-white border border-slate-200 rounded-md">
                  {knownIps.map((entry, idx) => (
                    <div
                      key={`${entry.ip}-${entry.at}-${idx}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-slate-800">
                          {entry.ip}
                        </span>
                        <span className="text-[10px] text-slate-400 ml-2">
                          {entry.source} · {new Date(entry.at).toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!blockedIps.includes(entry.ip) ? (
                          <button
                            type="button"
                            onClick={() => addBlocked(entry.ip)}
                            className="text-[11px] font-semibold px-2 py-0.5 rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            Block
                          </button>
                        ) : (
                          <Badge className="bg-rose-100 text-rose-700 text-[10px]">
                            Blocked
                          </Badge>
                        )}
                        {ipMode === "allowlist" && !allowedIps.includes(entry.ip) && (
                          <button
                            type="button"
                            onClick={() => addAllowed(entry.ip)}
                            className="text-[11px] font-semibold px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                          >
                            Allow
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Blocked IPs list */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Blocked IP Addresses / CIDRs ({blockedIps.length})
              </Label>
              <div className="flex gap-2">
                <Input
                  placeholder="e.g. 203.0.113.14 or 203.0.113.0/24"
                  value={newBlockIp}
                  onChange={(e) => setNewBlockIp(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addBlocked(newBlockIp);
                    }
                  }}
                  className="font-mono text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => addBlocked(newBlockIp)}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Add
                </Button>
              </div>
              {blockedIps.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {blockedIps.map((ip) => (
                    <span
                      key={ip}
                      className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-mono text-rose-800"
                    >
                      {ip}
                      <button
                        type="button"
                        onClick={() => setBlockedIps((prev) => prev.filter((x) => x !== ip))}
                        className="hover:text-rose-950 cursor-pointer"
                        aria-label={`Remove ${ip}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Allowed IPs list (allowlist mode) */}
            {ipMode === "allowlist" && (
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Allowed IP Addresses / CIDRs ({allowedIps.length})
                </Label>
                <div className="flex gap-2">
                  <Input
                    placeholder="e.g. 198.51.100.10 or 198.51.100.0/24"
                    value={newAllowIp}
                    onChange={(e) => setNewAllowIp(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addAllowed(newAllowIp);
                      }
                    }}
                    className="font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addAllowed(newAllowIp)}
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add
                  </Button>
                </div>
                {allowedIps.length === 0 ? (
                  <p className="text-[11px] text-amber-700">
                    Allowlist is empty — all non-blocked IPs are still allowed until you add at least one allowed IP.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {allowedIps.map((ip) => (
                      <span
                        key={ip}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-mono text-emerald-800"
                      >
                        {ip}
                        <button
                          type="button"
                          onClick={() => setAllowedIps((prev) => prev.filter((x) => x !== ip))}
                          className="hover:text-emerald-950 cursor-pointer"
                          aria-label={`Remove ${ip}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Note */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Admin Note (optional)
              </Label>
              <Input
                placeholder="Reason for blocking/restricting IP..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="text-xs"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={forceLogoutOnSave}
                onChange={(e) => setForceLogoutOnSave(e.target.checked)}
                className="w-4 h-4 rounded"
              />
              <span>Force sign out student&apos;s active sessions when saving</span>
            </label>
          </div>
        )}

        <DialogFooter className="flex flex-col sm:flex-row sm:justify-between gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleForceLogout}
            disabled={loading || saving}
            className="text-rose-700 border-rose-200 hover:bg-rose-50 gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            Force Sign Out Now
          </Button>
          <div className="flex gap-2 justify-end">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={loading || saving}
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save IP Rules"
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

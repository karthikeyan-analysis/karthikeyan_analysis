/**
 * One-time logins. The admin creates a username and password, gives it to the
 * student by hand, and the first phone (or computer) that uses it stays signed in.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import {
  Clock,
  Copy,
  Download,
  KeyRound,
  Laptop,
  Printer,
  RefreshCw,
  Smartphone,
  UserRound,
  UserX,
  X,
} from "lucide-react";
import { useData, type Student } from "../../context/DataContext";
import { KaBadge, KaButton, KaEmpty, KaField, KaPanel, KaPills, KaStatCard, kaInput } from "../../components/ka/ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import {
  cancelOneTimeLogin,
  createOneTimeLogins,
  listDeviceLogins,
  removeStudentDevice,
  setStudentPasswordLogin,
  type CreateLoginsResult,
  type DeviceLoginList,
  type LoginDeviceType,
  type RegisteredDevice,
  type WaitingLogin,
} from "../../features/security/deviceLoginApi";
import { downloadLoginsCsv, formatDate, loginsAsText, printLoginSlips } from "../../features/security/loginSlips";

type Filter = "all" | "none" | "waiting" | "signedIn";

interface Row {
  student: Student;
  devices: Partial<Record<LoginDeviceType, RegisteredDevice>>;
  codes: Partial<Record<LoginDeviceType, WaitingLogin>>;
  passwordOff: boolean;
}

const PAGE = 50;
const DEVICE_LABEL: Record<LoginDeviceType, string> = { phone: "Phone", web: "Computer" };

const formatDateTime = (ms: number) =>
  ms ? new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—";

const batchIdsOf = (s: Student) => (s.batchIds?.length ? s.batchIds : s.batchId ? [s.batchId] : []);

export default function StudentLogins() {
  const { students, batches } = useData();
  const [params, setParams] = useSearchParams();
  const focusId = params.get("student") || "";

  const [data, setData] = useState<DeviceLoginList | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [working, setWorking] = useState("");

  /** Students the create dialog is for; kept while it fades out. */
  const [createFor, setCreateFor] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [deviceType, setDeviceType] = useState<LoginDeviceType>("phone");
  const [validDays, setValidDays] = useState(7);
  const [turnOffPassword, setTurnOffPassword] = useState(true);
  const [creating, setCreating] = useState(false);
  const [result, setResult] = useState<CreateLoginsResult | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setData(await listDeviceLogins());
      setLoadError("");
    } catch (e: any) {
      setLoadError(e?.message || "Could not load the logins.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => void refresh(), [refresh]);

  const batchName = useCallback((id: string) => batches.find((b) => b.id === id)?.name || "", [batches]);

  const rows = useMemo<Row[]>(() => {
    const byStudent = new Map<string, Row>();
    for (const student of students) {
      byStudent.set(student.id, { student, devices: {}, codes: {}, passwordOff: false });
    }
    for (const device of data?.devices || []) {
      const row = byStudent.get(device.studentDocId);
      if (row) row.devices[device.deviceType] = device;
    }
    for (const code of data?.codes || []) {
      const row = byStudent.get(code.studentDocId);
      if (!row) continue;
      const current = row.codes[code.deviceType];
      if (!current || code.createdAtMs > current.createdAtMs) row.codes[code.deviceType] = code;
    }
    for (const id of data?.passwordOff || []) {
      const row = byStudent.get(id);
      if (row) row.passwordOff = true;
    }
    return [...byStudent.values()].sort((a, b) => a.student.name.localeCompare(b.student.name));
  }, [students, data]);

  const signedIn = (r: Row) => !!(r.devices.phone || r.devices.web);
  const waiting = (r: Row) => [r.codes.phone, r.codes.web].some((c) => c?.status === "unused");

  const inBatch = useMemo(
    () => rows.filter((r) => !batchId || batchIdsOf(r.student).includes(batchId)),
    [rows, batchId],
  );

  const shown = useMemo(() => {
    if (focusId) return rows.filter((r) => r.student.id === focusId);
    const q = search.trim().toLowerCase();
    return inBatch.filter((r) => {
      if (filter === "signedIn" && !signedIn(r)) return false;
      if (filter === "waiting" && !waiting(r)) return false;
      if (filter === "none" && (signedIn(r) || waiting(r))) return false;
      if (!q) return true;
      const s = r.student;
      return [s.name, s.studentId, s.email, r.codes.phone?.username, r.codes.web?.username]
        .some((value) => value?.toLowerCase().includes(q));
    });
  }, [rows, inBatch, focusId, search, filter]);

  useEffect(() => setLimit(PAGE), [batchId, search, filter]);

  const visible = shown.slice(0, limit);
  // Bulk create only ever acts on students currently listed by the filters.
  const chosen = shown.filter((r) => selected.has(r.student.id) && r.student.status !== "inactive");
  const selectable = shown.filter((r) => r.student.status !== "inactive");
  const allChosen = selectable.length > 0 && chosen.length === selectable.length;

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const openCreate = (ids: string[], type: LoginDeviceType = "phone") => {
    setDeviceType(type);
    setCreateFor(ids);
    setCreateOpen(true);
  };

  const replacing = createFor.filter((id) => rows.find((r) => r.student.id === id)?.devices[deviceType]).length;

  const create = async () => {
    setCreating(true);
    const total: CreateLoginsResult = { items: [], skipped: [] };
    try {
      await createOneTimeLogins(createFor, { deviceType, validDays, turnOffPassword }, (part) => {
        total.items.push(...part.items);
        total.skipped.push(...part.skipped);
      });
    } catch (e: any) {
      toast.error(e?.message || "Could not create the logins.");
    } finally {
      setCreating(false);
      // Passwords cannot be fetched again, so show whatever was made.
      if (total.items.length || total.skipped.length) {
        setResult(total);
        setCreateOpen(false);
        setSelected(new Set());
      }
      void refresh();
    }
  };

  const act = async (key: string, question: string, run: () => Promise<unknown>, done: string) => {
    if (question && !window.confirm(question)) return;
    setWorking(key);
    try {
      await run();
      toast.success(done);
      await refresh();
    } catch (e: any) {
      toast.error(e?.message || "That did not work.");
    } finally {
      setWorking("");
    }
  };

  const closeResult = () => {
    if (
      result?.items.length &&
      !window.confirm("Close now? These passwords cannot be shown again. Copy, print or download them first.")
    ) {
      return;
    }
    setResult(null);
  };

  const deviceCell = (row: Row, type: LoginDeviceType) => {
    const device = row.devices[type];
    const code = row.codes[type];
    const key = `${row.student.id}_${type}`;
    return (
      <div className="space-y-1.5">
        {device && (
          <div className="space-y-0.5">
            <span className="flex items-center gap-1.5">
              <KaBadge tone="green">Signed in</KaBadge>
              <button
                type="button"
                disabled={working === key}
                className="text-[11px] font-bold text-red-600 hover:underline disabled:opacity-50"
                onClick={() =>
                  void act(
                    key,
                    `Remove this ${DEVICE_LABEL[type].toLowerCase()} from ${row.student.name}? It is logged out, and needs a new one-time login to get back in.`,
                    () => removeStudentDevice(row.student.id, type),
                    "Device removed",
                  )
                }
              >
                Remove
              </button>
            </span>
            <p className="text-[12px] font-semibold text-slate-800">{device.deviceName || DEVICE_LABEL[type]}</p>
            <p className="text-[11px] text-slate-500">
              Since {formatDate(device.registeredAtMs)} · last seen {formatDateTime(device.lastSeenAtMs)}
            </p>
            <p className="text-[11px] text-slate-500" title={`Registered from ${device.registeredIp || "unknown"}`}>
              IP {device.lastIp || device.registeredIp || "unknown"}
            </p>
          </div>
        )}
        {code && (
          <div className="space-y-0.5">
            <span className="flex items-center gap-1.5">
              <KaBadge tone={code.status === "unused" ? "orange" : "red"}>
                {code.status === "unused" ? "Code not used yet" : code.status === "expired" ? "Code expired" : "Code locked"}
              </KaBadge>
              <button
                type="button"
                disabled={working === code.username}
                className="text-[11px] font-bold text-slate-600 hover:underline disabled:opacity-50"
                onClick={() =>
                  void act(code.username, `Cancel the login ${code.username}?`, () => cancelOneTimeLogin(code.username), "Login cancelled")
                }
              >
                Cancel
              </button>
            </span>
            <p className="font-mono text-[12px] text-slate-700">{code.username}</p>
            {code.status === "unused" && code.expiresAtMs > 0 && (
              <p className="text-[11px] text-slate-500">Valid until {formatDate(code.expiresAtMs)}</p>
            )}
          </div>
        )}
        {!device && !code && <span className="text-[12px] text-slate-400">Not set up</span>}
      </div>
    );
  };

  const focused = focusId ? rows.find((r) => r.student.id === focusId) : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KaStatCard icon={UserRound} label="Students" value={inBatch.length} />
        <KaStatCard icon={Smartphone} label="Signed in on phone" value={data ? inBatch.filter((r) => r.devices.phone).length : "…"} tone="green" />
        <KaStatCard icon={Clock} label="Code not used yet" value={data ? inBatch.filter(waiting).length : "…"} tone="orange" />
        <KaStatCard icon={UserX} label="Not set up" value={data ? inBatch.filter((r) => !signedIn(r) && !waiting(r)).length : "…"} tone="red" />
      </div>

      <KaPanel
        title="One-Time Logins"
        icon={KeyRound}
        tone="tint"
        action={
          <div className="flex flex-wrap gap-2">
            <KaButton variant="outline" size="sm" icon={RefreshCw} disabled={loading} onClick={() => void refresh()}>
              Refresh
            </KaButton>
            <KaButton size="sm" icon={KeyRound} disabled={!data || chosen.length === 0} onClick={() => openCreate(chosen.map((r) => r.student.id))}>
              Create logins{chosen.length ? ` (${chosen.length})` : ""}
            </KaButton>
          </div>
        }
      >
        <p className="mb-3 text-[12px] text-slate-600">
          Create a login and give it to the student yourself. It works once; the phone that uses it stays signed in.
          To move a student to a new phone, create a new login.
        </p>

        {loadError && (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-[13px] text-red-700">{loadError}</p>
        )}

        {focusId ? (
          <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-slate-700">
            Showing {focused?.student.name || "one student"} only
            <KaButton variant="soft" size="sm" icon={X} onClick={() => setParams({})}>
              Show all students
            </KaButton>
          </div>
        ) : (
          <div className="mb-3 space-y-3">
            <div className="grid gap-2 sm:grid-cols-[1fr_260px]">
              <input
                className={kaInput}
                placeholder="Search name, student ID, email or username"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select className={kaInput} value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Batch">
                <option value="">All batches</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <KaPills<Filter>
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All" },
                { value: "none", label: "Not set up" },
                { value: "waiting", label: "Code not used yet" },
                { value: "signedIn", label: "Signed in" },
              ]}
            />
          </div>
        )}

        {shown.length === 0 ? (
          <KaEmpty icon={UserRound} title="No students match" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left">
              <thead>
                <tr className="border-b border-[#E6E2F6] text-[11px] font-bold uppercase text-slate-500">
                  <th className="w-8 py-2">
                    <input
                      type="checkbox"
                      aria-label="Select all listed students"
                      checked={allChosen}
                      onChange={() => setSelected(allChosen ? new Set() : new Set(selectable.map((r) => r.student.id)))}
                    />
                  </th>
                  <th className="py-2">Student</th>
                  <th className="py-2">Phone</th>
                  <th className="py-2">Computer</th>
                  <th className="py-2">Own password</th>
                  <th className="py-2 text-right">New login</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const s = row.student;
                  const inactive = s.status === "inactive";
                  const hasOwnPassword = !!(s.portalUsername || s.portalPassword);
                  return (
                    <tr key={s.id} className="border-b border-slate-100 align-top">
                      <td className="py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${s.name}`}
                          disabled={inactive}
                          checked={selected.has(s.id) && !inactive}
                          onChange={() => toggle(s.id)}
                        />
                      </td>
                      <td className="py-3 pr-3">
                        <p className="text-[13px] font-bold text-ka-ink">{s.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {[s.studentId, batchIdsOf(s).map(batchName).filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                        </p>
                        {inactive && <KaBadge tone="gray">Inactive</KaBadge>}
                      </td>
                      <td className="py-3 pr-3">{data ? deviceCell(row, "phone") : "…"}</td>
                      <td className="py-3 pr-3">{data ? deviceCell(row, "web") : "…"}</td>
                      <td className="py-3 pr-3">
                        {!data ? (
                          "…"
                        ) : hasOwnPassword ? (
                          <div className="space-y-1">
                            <KaBadge tone={row.passwordOff ? "gray" : "blue"}>{row.passwordOff ? "Off" : "On"}</KaBadge>
                            <button
                              type="button"
                              disabled={working === `${s.id}_password`}
                              className="block text-[11px] font-bold text-ka-purple hover:underline disabled:opacity-50"
                              onClick={() =>
                                void act(
                                  `${s.id}_password`,
                                  row.passwordOff
                                    ? `Let ${s.name} use their old username and password again? It works on any device.`
                                    : `Switch off the old username and password of ${s.name}?`,
                                  () => setStudentPasswordLogin(s.id, row.passwordOff),
                                  row.passwordOff ? "Password switched on" : "Password switched off",
                                )
                              }
                            >
                              {row.passwordOff ? "Switch on" : "Switch off"}
                            </button>
                          </div>
                        ) : (
                          <span className="text-[12px] text-slate-400">None</span>
                        )}
                      </td>
                      <td className="py-3">
                        <div className="flex justify-end gap-1.5">
                          <KaButton variant="outline" size="sm" icon={Smartphone} disabled={!data || inactive} onClick={() => openCreate([s.id], "phone")}>
                            Phone
                          </KaButton>
                          <KaButton variant="soft" size="sm" icon={Laptop} disabled={!data || inactive} onClick={() => openCreate([s.id], "web")}>
                            Computer
                          </KaButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {shown.length > visible.length && (
              <div className="pt-3 text-center">
                <KaButton variant="soft" size="sm" onClick={() => setLimit((n) => n + PAGE)}>
                  Show more ({shown.length - visible.length} left)
                </KaButton>
              </div>
            )}
          </div>
        )}
      </KaPanel>

      <Dialog open={createOpen} onOpenChange={(open) => !open && !creating && setCreateOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {createFor.length === 1
                ? `New login for ${rows.find((r) => r.student.id === createFor[0])?.student.name || "student"}`
                : `New logins for ${createFor.length} students`}
            </DialogTitle>
            <DialogDescription>Each username and password works once.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <KaField
              label="Where will it be used?"
              hint={deviceType === "phone" ? "The Karthikeyan Analysis app (version 1.0.4 or newer)." : "The website on a computer, or on an iPhone browser."}
            >
              <select className={kaInput} value={deviceType} onChange={(e) => setDeviceType(e.target.value as LoginDeviceType)}>
                <option value="phone">Student's phone (app)</option>
                <option value="web">Student's computer (website)</option>
              </select>
            </KaField>
            <KaField label="If not used, it expires in">
              <select className={kaInput} value={validDays} onChange={(e) => setValidDays(Number(e.target.value))}>
                <option value={1}>1 day</option>
                <option value={3}>3 days</option>
                <option value={7}>7 days</option>
                <option value={30}>30 days</option>
                <option value={0}>No time limit</option>
              </select>
            </KaField>
            <label className="flex cursor-pointer items-start gap-2 text-[13px]">
              <input type="checkbox" className="mt-1" checked={turnOffPassword} onChange={(e) => setTurnOffPassword(e.target.checked)} />
              <span>
                <span className="font-bold">Switch off their old password once this is used</span>
                <span className="block text-[11px] text-slate-500">So an earlier username and password cannot be shared.</span>
              </span>
            </label>
            {replacing > 0 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[12px] text-amber-800">
                {replacing === 1 ? "1 student already has" : `${replacing} students already have`} a {DEVICE_LABEL[deviceType].toLowerCase()} signed in. It
                is logged out when the new login is used.
              </p>
            )}
          </div>
          <DialogFooter>
            <KaButton variant="soft" disabled={creating} onClick={() => setCreateOpen(false)}>
              Cancel
            </KaButton>
            <KaButton disabled={creating} onClick={() => void create()}>
              {creating ? "Creating…" : "Create"}
            </KaButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!result} onOpenChange={(open) => !open && closeResult()}>
        <DialogContent className="max-w-2xl" onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>
              {result?.items.length === 1 ? "1 login created" : `${result?.items.length || 0} logins created`}
            </DialogTitle>
            <DialogDescription>
              Give these to the students now. The passwords are not stored and cannot be shown again.
            </DialogDescription>
          </DialogHeader>
          {result && (
            <div className="space-y-3">
              {result.items.length > 0 && (
                <>
                  <div className="flex flex-wrap gap-2">
                    <KaButton
                      variant="outline"
                      size="sm"
                      icon={Copy}
                      onClick={() =>
                        void navigator.clipboard.writeText(loginsAsText(result.items)).then(
                          () => toast.success("Copied"),
                          () => toast.error("Could not copy. Select the text instead."),
                        )
                      }
                    >
                      Copy all
                    </KaButton>
                    <KaButton
                      variant="outline"
                      size="sm"
                      icon={Printer}
                      onClick={() => {
                        if (!printLoginSlips(result.items, batchName)) toast.error("Allow pop-ups for this site to print.");
                      }}
                    >
                      Print slips
                    </KaButton>
                    <KaButton variant="outline" size="sm" icon={Download} onClick={() => downloadLoginsCsv(result.items, batchName)}>
                      Download CSV
                    </KaButton>
                  </div>
                  <div className="max-h-[50vh] overflow-auto rounded-lg border border-[#E6E2F6]">
                    <table className="w-full text-left text-[13px]">
                      <thead className="sticky top-0 bg-ka-lav text-[11px] font-bold uppercase text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Student</th>
                          <th className="px-3 py-2">Username</th>
                          <th className="px-3 py-2">Password</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.items.map((item) => (
                          <tr key={item.username} className="border-t border-slate-100">
                            <td className="px-3 py-2 font-semibold">{item.name}</td>
                            <td className="select-all px-3 py-2 font-mono">{item.username}</td>
                            <td className="select-all px-3 py-2 font-mono font-bold">{item.password}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              {result.skipped.length > 0 && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[12px] text-amber-800">
                  Skipped: {result.skipped.map((s) => `${s.name} (${s.reason})`).join(", ")}
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <KaButton onClick={closeResult}>Done</KaButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

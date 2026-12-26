import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { Check, Copy, History, KeyRound, Pencil, Trash2, UserCheck, UserPlus, Users, X } from "lucide-react";
import { useData } from "../../context/DataContext";
import { useAuth } from "../../context/AuthContext";
import { KaBadge, KaButton, KaEmpty, KaField, KaPanel, KaPills, kaInput } from "../../components/ka/ui";
import {
  createMentor,
  decideDeleteRequest,
  listAuditEntries,
  listMonitorFlags,
  resetMentorPassword,
  setMentorActive,
  subscribeDeleteRequests,
  subscribeMentors,
  updateMentorAssignment,
  type AuditEntry,
  type DeleteRequest,
  type Mentor,
  type MonitorFlag,
} from "../../features/mentors/mentorApi";
import { subjectOptions } from "../../features/classContent/subjects";
import { cn } from "../../components/ui/utils";

type Tab = "mentors" | "activity" | "requests" | "flags";

const when = (iso?: string) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

function ChipPicker({ options, value, onChange }: { options: { id: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  if (!options.length) return <p className="text-xs text-slate-500">Nothing to choose from yet.</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o.id) : [...value, o.id])}
            className={cn(
              "flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold",
              on ? "border-ka-purple bg-ka-lav text-ka-purple" : "border-[#DDD8F3] text-slate-600 hover:bg-slate-50",
            )}
          >
            {on && <Check className="h-3 w-3" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const emptyForm = { name: "", username: "", password: "", subjects: [] as string[], batchIds: [] as string[] };

export default function MentorsPage() {
  const { batches } = useData();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "mentors";

  const [mentors, setMentors] = useState<Mentor[]>([]);
  const [requests, setRequests] = useState<DeleteRequest[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [flags, setFlags] = useState<MonitorFlag[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [credentials, setCredentials] = useState<{ username: string; password: string } | null>(null);

  useEffect(() => subscribeMentors(setMentors, (e) => toast.error(e.message)), []);
  useEffect(() => subscribeDeleteRequests(setRequests), []);
  useEffect(() => {
    if (tab === "activity") listAuditEntries().then(setAudit).catch((e) => toast.error(e.message));
    if (tab === "flags") listMonitorFlags().then(setFlags).catch((e) => toast.error(e.message));
  }, [tab]);

  const subjects = useMemo(() => subjectOptions(batches), [batches]);
  const batchName = (id: string) => batches.find((b) => b.id === id)?.name || "Removed batch";
  const pending = requests.filter((r) => r.status === "pending");

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      return true;
    } catch (e: any) {
      toast.error(e?.message || "Something went wrong.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!form.name.trim()) return toast.error("Enter the mentor's name.");
    if (!form.subjects.length) return toast.error("Assign at least one subject.");
    if (!form.batchIds.length) return toast.error("Assign at least one batch.");
    if (editing) {
      const ok = await run(
        () => updateMentorAssignment(editing, { name: form.name.trim(), subjects: form.subjects, batchIds: form.batchIds }),
        "Assignment saved",
      );
      if (ok) {
        setEditing(null);
        setForm(emptyForm);
      }
      return;
    }
    if (!/^[a-z0-9][a-z0-9._-]{2,30}$/.test(form.username.trim().toLowerCase())) {
      return toast.error("Username needs 3–31 letters or numbers (dot, dash and underscore allowed).");
    }
    if (form.password.length < 6) return toast.error("Password needs at least 6 characters.");
    await run(async () => {
      const created = await createMentor(form);
      setCredentials({ username: created.username, password: created.password });
      setForm(emptyForm);
    }, "Mentor account created");
  };

  const resetPassword = async (m: Mentor) => {
    const password = window.prompt(`New password for ${m.name} (at least 6 characters)`);
    if (!password) return;
    await run(async () => {
      const out = await resetMentorPassword(m.uid, password);
      setCredentials({ username: out.username, password: out.password });
    }, "Password changed");
  };

  return (
    <div className="space-y-4">
      <KaPills<Tab>
        value={tab}
        onChange={(v) => setParams(v === "mentors" ? {} : { tab: v })}
        options={[
          { value: "mentors", label: `Mentors (${mentors.length})` },
          { value: "activity", label: "Activity Log" },
          { value: "requests", label: `Delete Requests (${pending.length})` },
          { value: "flags", label: "Flags / Reports" },
        ]}
      />

      {credentials && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-green-200 bg-green-50 p-4">
          <div className="text-sm text-green-900">
            <p className="font-bold">Share these sign-in details with the mentor. The password is not shown again.</p>
            <p>
              Username: <b>{credentials.username}</b> · Password: <b>{credentials.password}</b> · Sign in at {window.location.origin}/mentor/login or in the app
            </p>
          </div>
          <div className="flex gap-2">
            <KaButton
              variant="outline"
              size="sm"
              icon={Copy}
              onClick={() => {
                void navigator.clipboard.writeText(`Username: ${credentials.username}\nPassword: ${credentials.password}\n${window.location.origin}/mentor/login`);
                toast.success("Copied");
              }}
            >
              Copy
            </KaButton>
            <KaButton variant="soft" size="sm" icon={X} onClick={() => setCredentials(null)}>
              Close
            </KaButton>
          </div>
        </div>
      )}

      {tab === "mentors" && (
        <div className="grid items-start gap-4 xl:grid-cols-[1fr_380px]">
          <KaPanel title="Mentor Accounts" icon={Users} bodyClassName="p-0">
            {mentors.length === 0 ? (
              <KaEmpty icon={Users} title="No mentors yet">
                Create the first mentor with the form on this page.
              </KaEmpty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[13px]">
                  <thead className="bg-ka-lav/60 text-[11px] font-bold uppercase text-slate-600">
                    <tr>
                      {["Mentor", "Subjects", "Batches", "Status", "Actions"].map((h) => (
                        <th key={h} className="px-4 py-2.5">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {mentors.map((m) => (
                      <tr key={m.uid} className="align-top">
                        <td className="px-4 py-3">
                          <p className="font-bold text-ka-ink">{m.name}</p>
                          <p className="text-xs text-slate-500">@{m.username}</p>
                        </td>
                        <td className="px-4 py-3">{m.subjects.join(", ") || "—"}</td>
                        <td className="px-4 py-3">{m.batchIds.map(batchName).join(", ") || "—"}</td>
                        <td className="px-4 py-3">
                          <KaBadge tone={m.active ? "green" : "red"}>{m.active ? "Active" : "Deactivated"}</KaBadge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            <KaButton
                              variant="outline"
                              size="sm"
                              icon={Pencil}
                              onClick={() => {
                                setEditing(m.uid);
                                setForm({ name: m.name, username: m.username, password: "", subjects: m.subjects, batchIds: m.batchIds });
                              }}
                            >
                              Assign
                            </KaButton>
                            <KaButton variant="soft" size="sm" icon={KeyRound} disabled={busy} onClick={() => resetPassword(m)}>
                              Password
                            </KaButton>
                            <KaButton
                              variant={m.active ? "danger" : "success"}
                              size="sm"
                              icon={UserCheck}
                              disabled={busy}
                              onClick={() => {
                                if (m.active && !window.confirm(`Deactivate ${m.name}? They are signed out and can't sign in until reactivated.`)) return;
                                void run(() => setMentorActive(m.uid, !m.active), m.active ? "Mentor deactivated" : "Mentor activated");
                              }}
                            >
                              {m.active ? "Deactivate" : "Activate"}
                            </KaButton>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </KaPanel>

          <KaPanel title={editing ? "Edit Assignment" : "Create Mentor"} icon={UserPlus} tone="navy">
            <div className="space-y-3">
              <KaField label="Mentor Name" required>
                <input className={kaInput} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Dr. Karthik" />
              </KaField>
              {!editing && (
                <div className="grid grid-cols-2 gap-3">
                  <KaField label="Username" required>
                    <input className={kaInput} value={form.username} autoComplete="off" onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="karthik" />
                  </KaField>
                  <KaField label="Password" required>
                    <input className={kaInput} value={form.password} autoComplete="new-password" onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="6+ characters" />
                  </KaField>
                </div>
              )}
              <div>
                <p className="mb-1 text-[12px] font-bold text-slate-800">
                  Subjects<span className="text-red-600">*</span>
                </p>
                <ChipPicker options={subjects.map((s) => ({ id: s, label: s }))} value={form.subjects} onChange={(subjectsNext) => setForm({ ...form, subjects: subjectsNext })} />
              </div>
              <div>
                <p className="mb-1 text-[12px] font-bold text-slate-800">
                  Batches<span className="text-red-600">*</span>
                </p>
                <ChipPicker options={batches.map((b) => ({ id: b.id, label: b.name }))} value={form.batchIds} onChange={(batchIds) => setForm({ ...form, batchIds })} />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <KaButton
                  variant="soft"
                  onClick={() => {
                    setEditing(null);
                    setForm(emptyForm);
                  }}
                >
                  Cancel
                </KaButton>
                <KaButton disabled={busy} onClick={() => void submit()}>
                  {editing ? "Save Assignment" : "Create Mentor"}
                </KaButton>
              </div>
            </div>
          </KaPanel>
        </div>
      )}

      {tab === "activity" && (
        <KaPanel title="Uploads and evaluations by mentors" icon={History} bodyClassName="p-0">
          {audit.length === 0 ? (
            <KaEmpty icon={History} title="No mentor activity yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[13px]">
                <thead className="bg-ka-lav/60 text-[11px] font-bold uppercase text-slate-600">
                  <tr>
                    {["Date & Time", "Mentor", "Action", "Item", "Subject / Batch"].map((h) => (
                      <th key={h} className="px-4 py-2.5">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {audit.map((a) => (
                    <tr key={a.id}>
                      <td className="whitespace-nowrap px-4 py-2.5">{when(a.at)}</td>
                      <td className="px-4 py-2.5 font-semibold">{a.actorName}</td>
                      <td className="px-4 py-2.5">
                        <KaBadge tone="purple">{a.action}</KaBadge>
                      </td>
                      <td className="px-4 py-2.5">{a.itemTitle}</td>
                      <td className="px-4 py-2.5 text-slate-600">{[a.subject, a.batchId ? batchName(a.batchId) : ""].filter(Boolean).join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </KaPanel>
      )}

      {tab === "requests" && (
        <KaPanel title="Delete requests" icon={Trash2} bodyClassName="p-0">
          {requests.length === 0 ? (
            <KaEmpty icon={Trash2} title="No delete requests">
              Mentors can't delete published content. Their requests appear here.
            </KaEmpty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {requests.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ka-ink">{r.itemTitle}</p>
                    <p className="text-xs text-slate-500">
                      {r.itemType} · asked by {r.mentorName} on {when(r.createdAt)}
                      {r.reason ? ` · "${r.reason}"` : ""}
                    </p>
                  </div>
                  {r.status === "pending" ? (
                    <div className="flex gap-2">
                      <KaButton
                        variant="danger"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm(`Delete "${r.itemTitle}" for everyone?`)) return;
                          void run(() => decideDeleteRequest(r, true, user!.id), "Approved and deleted");
                        }}
                      >
                        Approve & Delete
                      </KaButton>
                      <KaButton variant="soft" size="sm" disabled={busy} onClick={() => void run(() => decideDeleteRequest(r, false, user!.id), "Request rejected")}>
                        Reject
                      </KaButton>
                    </div>
                  ) : (
                    <KaBadge tone={r.status === "approved" ? "red" : "gray"}>{r.status === "approved" ? "Approved" : "Rejected"}</KaBadge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </KaPanel>
      )}

      {tab === "flags" && (
        <KaPanel title="Students flagged during tests" bodyClassName="p-0">
          {flags.length === 0 ? (
            <KaEmpty title="No flags reported" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {flags.map((f) => (
                <li key={f.id} className="px-4 py-3">
                  <p className="text-sm font-bold text-ka-ink">
                    {f.studentName} {f.testTitle ? `· ${f.testTitle}` : ""}
                  </p>
                  <p className="text-sm text-slate-700">{f.reason}</p>
                  <p className="text-xs text-slate-500">
                    {f.byName} · {when(f.at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </KaPanel>
      )}
    </div>
  );
}

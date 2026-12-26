import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { CalendarDays, ChevronRight, Info, Pencil, Plus, Trash2, Video, X } from "lucide-react";
import { useData } from "../../context/DataContext";
import { useAuth } from "../../context/AuthContext";
import { KaBadge, KaButton, KaEmpty, KaField, KaMonthCalendar, KaPanel, kaInput } from "../../components/ka/ui";
import { createLiveClass, deleteLiveClass, subscribeToLiveClassesForAdmin, updateLiveClass } from "../../features/liveClasses/liveClassApi";
import type { LiveClass } from "../../features/liveClasses/types";
import { getLiveClassBatchIds } from "../../features/liveClasses/liveClassBatchUtils";
import { formatClock } from "../../features/liveClasses/classSchedule";
import { combineDateTime } from "../../features/worksheets/worksheetUtils";
import { addMonths, dayKey, groupByDay } from "../../features/portal/calendarUtils";
import { subjectOptions } from "../../features/classContent/subjects";
import { cn } from "../../components/ui/utils";

const KEEP = "__keep";

const emptyForm = (date: string) => ({
  batch: "",
  date,
  subject: "Statistics",
  topic: "",
  start: "17:00",
  end: "19:00",
  video: "mandatory" as "mandatory" | "optional",
});

const classDay = (c: LiveClass) => (c.scheduledAt ? new Date(c.scheduledAt) : null);
const timeValue = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export default function ClassSchedulePage() {
  const { batches } = useData();
  const { user } = useAuth();
  const today = new Date();
  const [classes, setClasses] = useState<LiveClass[]>([]);
  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [selected, setSelected] = useState(dayKey(today));
  const [formOpen, setFormOpen] = useState(true);
  const [editing, setEditing] = useState<LiveClass | null>(null);
  const [form, setForm] = useState(() => emptyForm(dayKey(today)));
  const [busy, setBusy] = useState(false);

  useEffect(() => subscribeToLiveClassesForAdmin(setClasses, (e) => toast.error(e.message)), []);

  const byDay = useMemo(() => groupByDay(classes, classDay), [classes]);
  const dayClasses = (byDay[selected] || []).slice().sort((a, b) => (a.scheduledAt || "").localeCompare(b.scheduledAt || ""));
  const selectedDate = new Date(`${selected}T00:00:00`);
  const subjects = useMemo(() => subjectOptions(batches, form.batch && form.batch !== KEEP ? [form.batch] : undefined), [batches, form.batch]);
  const batchName = (id: string) => batches.find((b) => b.id === id)?.name || id;

  const pickDay = (key: string) => {
    setSelected(key);
    const d = new Date(`${key}T00:00:00`);
    setView({ year: d.getFullYear(), month: d.getMonth() });
    if (!editing) setForm((f) => ({ ...f, date: key }));
  };

  const startNew = () => {
    setEditing(null);
    setForm(emptyForm(selected));
    setFormOpen(true);
  };

  const startEdit = (c: LiveClass) => {
    const ids = getLiveClassBatchIds(c);
    setEditing(c);
    setForm({
      batch: ids.length > 1 ? KEEP : ids[0] || "",
      date: c.scheduledAt ? dayKey(new Date(c.scheduledAt)) : selected,
      subject: c.subject,
      topic: c.name && c.name !== c.subject ? c.name : "",
      start: timeValue(c.scheduledAt),
      end: timeValue(c.scheduledEndAt),
      video: c.studentVideo === "optional" ? "optional" : "mandatory",
    });
    setFormOpen(true);
  };

  const submit = async () => {
    const start = combineDateTime(form.date, form.start);
    const end = combineDateTime(form.date, form.end);
    if (!form.batch) return toast.error("Choose a batch.");
    if (!form.subject) return toast.error("Choose the class name.");
    if (!start || !end) return toast.error("Choose the class date, start time and end time.");
    if (end <= start) return toast.error("End time must be after the start time.");

    const fields = {
      name: form.topic.trim() || form.subject,
      subject: form.subject,
      scheduledAt: start.toISOString(),
      scheduledEndAt: end.toISOString(),
      studentVideo: form.video,
    };
    setBusy(true);
    try {
      if (editing) {
        await updateLiveClass(editing.id, {
          ...fields,
          ...(form.batch !== KEEP ? { batchIds: [form.batch] } : {}),
        });
        toast.success("Class updated");
      } else {
        await createLiveClass({ ...fields, batchIds: [form.batch], hostUids: [user!.id], createdBy: user!.id });
        toast.success("Class scheduled");
      }
      pickDay(form.date);
      setEditing(null);
      setForm(emptyForm(form.date));
    } catch (e: any) {
      toast.error(e?.message || "Could not save the class.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: LiveClass) => {
    if (!window.confirm(`Delete "${c.name}"? Students will no longer see this class.`)) return;
    try {
      await deleteLiveClass(c.id);
      if (editing?.id === c.id) startNew();
      toast.success("Class deleted");
    } catch (e: any) {
      toast.error(e?.message || "Could not delete the class.");
    }
  };

  const dayLabel = `${selectedDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}${
    selected === dayKey(today) ? " (Today)" : ` (${selectedDate.toLocaleDateString("en-GB", { weekday: "long" })})`
  }`;

  return (
    <div className={cn("grid items-start gap-4", formOpen && "xl:grid-cols-[1fr_360px]")}>
      <KaPanel
        title="Live Class – Schedule"
        icon={Video}
        action={
          <KaButton size="sm" icon={Plus} onClick={startNew}>
            Quick Schedule
          </KaButton>
        }
      >
        <div className="grid gap-4 md:grid-cols-[300px_1fr]">
          <KaMonthCalendar
            year={view.year}
            month={view.month}
            selected={selected}
            onSelect={pickDay}
            onMonth={(d) => setView((v) => addMonths(v.year, v.month, d))}
            markedDays={new Set(Object.keys(byDay))}
            markColor="#16A34A"
            legend={[
              { color: "#16A34A", label: "Class Scheduled" },
              { color: "#4C1DB5", label: "Today" },
            ]}
          />
          <div className="overflow-hidden rounded-xl border border-[#E6E2F6]">
            <div className="flex items-center justify-between bg-ka-lav px-3 py-2.5">
              <span className="flex items-center gap-2 text-sm font-bold text-ka-ink">
                <CalendarDays className="h-4 w-4 text-ka-purple" />
                {dayLabel}
              </span>
              <button
                type="button"
                aria-label="Next day"
                className="rounded p-1 hover:bg-white"
                onClick={() => pickDay(dayKey(new Date(selectedDate.getTime() + 86_400_000 + 3_600_000)))}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            {dayClasses.length === 0 ? (
              <KaEmpty icon={Video} title="No class on this day">
                Use “Quick Schedule” to add one.
              </KaEmpty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {dayClasses.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-3 py-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E7F8EC] text-[#16A34A]">
                      <Video className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ka-ink">
                        {c.subject}
                        {c.name && c.name !== c.subject ? <span className="font-medium text-slate-500"> · {c.name}</span> : null}
                      </p>
                      <p className="text-xs text-slate-600">
                        {c.scheduledAt ? formatClock(c.scheduledAt) : "—"}
                        {c.scheduledEndAt ? ` – ${formatClock(c.scheduledEndAt)}` : ""}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">{getLiveClassBatchIds(c).map(batchName).join(", ")}</p>
                    </div>
                    {c.status !== "scheduled" && <KaBadge tone={c.status === "active" ? "red" : "gray"}>{c.status === "active" ? "Live" : "Ended"}</KaBadge>}
                    <button type="button" aria-label={`Edit ${c.name}`} className="rounded p-1.5 text-ka-ink hover:bg-ka-lav" onClick={() => startEdit(c)}>
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label={`Delete ${c.name}`} className="rounded p-1.5 text-red-600 hover:bg-red-50" onClick={() => void remove(c)}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Recordings, attendance and co-host settings are in the{" "}
          <Link to="/admin/live-classes" className="font-semibold text-ka-purple underline">
            Live Studio
          </Link>
          .
        </p>
      </KaPanel>

      {formOpen && (
        <KaPanel
          tone="navy"
          title={editing ? "Edit Live Class" : "Schedule Live Class"}
          icon={Video}
          action={
            <button type="button" aria-label="Close form" className="rounded p-1 hover:bg-white/10" onClick={() => setFormOpen(false)}>
              <X className="h-4 w-4" />
            </button>
          }
        >
          <div className="space-y-3">
            <KaField label="Batch" required>
              <select className={kaInput} value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })}>
                <option value="">Select batch</option>
                {editing && getLiveClassBatchIds(editing).length > 1 && (
                  <option value={KEEP}>Keep: {getLiveClassBatchIds(editing).map(batchName).join(", ")}</option>
                )}
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </KaField>
            <KaField label="Class Date" required>
              <input type="date" className={kaInput} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </KaField>
            <KaField label="Class Name" required>
              <select className={kaInput} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}>
                {(subjects.includes(form.subject) ? subjects : [form.subject, ...subjects]).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </KaField>
            <KaField label="Topic">
              <input className={kaInput} value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} placeholder="Descriptive Statistics" />
            </KaField>
            <div className="grid grid-cols-2 gap-3">
              <KaField label="Start Time" required>
                <input type="time" className={kaInput} value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
              </KaField>
              <KaField label="End Time" required>
                <input type="time" className={kaInput} value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} />
              </KaField>
            </div>
            <fieldset>
              <legend className="mb-1 flex items-center gap-1 text-[12px] font-bold text-slate-800">
                Student Video Option<span className="text-red-600">*</span>
                <span title="Mandatory: the student's camera turns on when they join. Student choice: they can turn it on or off.">
                  <Info className="h-3.5 w-3.5 text-slate-500" />
                </span>
              </legend>
              <div className="overflow-hidden rounded-lg border border-[#DDD8F3]">
                {(
                  [
                    ["mandatory", "Video ON (Mandatory)"],
                    ["optional", "Video ON / OFF (Student Choice)"],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className={cn("flex cursor-pointer items-center gap-2.5 px-3 py-2.5 text-[13px] font-semibold", form.video === value && "bg-ka-lav")}>
                    <input type="radio" name="video" className="h-4 w-4 accent-[#4C1DB5]" checked={form.video === value} onChange={() => setForm({ ...form, video: value })} />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <KaButton variant="soft" onClick={startNew}>
                Cancel
              </KaButton>
              <KaButton icon={CalendarDays} disabled={busy} onClick={() => void submit()}>
                {editing ? "Save Changes" : "Schedule Class"}
              </KaButton>
            </div>
          </div>
        </KaPanel>
      )}
    </div>
  );
}

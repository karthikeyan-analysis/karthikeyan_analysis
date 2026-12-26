import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { CalendarDays, ChevronRight, Clock, Info, Monitor, Pencil, Plus, Trash2 } from "lucide-react";
import { useData } from "../../context/DataContext";
import { KaBadge, KaButton, KaEmpty, KaField, KaMonthCalendar, KaPanel, kaInput } from "../../components/ka/ui";
import { createExamTest, deleteExamTest, listExamTestsForAdmin, updateExamTest } from "../../features/exams/examApi";
import { getExamBatchIds, formatExamBatchLabel } from "../../features/exams/examBatchUtils";
import type { ExamTest } from "../../features/exams/types";
import type { MobileMonitoringMode } from "../../features/monitoring/monitorTypes";
import { DEFAULT_EXAM_SETTINGS } from "../../features/exams/settings";
import { DEFAULT_MARKS_PER_QUESTION } from "../../features/exams/examMarks";
import { combineDateTime } from "../../features/worksheets/worksheetUtils";
import { formatClock } from "../../features/liveClasses/classSchedule";
import { addMonths, dayKey, groupByDay } from "../../features/portal/calendarUtils";
import { cn } from "../../components/ui/utils";

const KEEP = "__keep";

const emptyForm = (date: string) => ({
  batch: "",
  name: "",
  questions: "100",
  duration: "90",
  date,
  start: "20:00",
  end: "21:30",
  monitoring: "required" as MobileMonitoringMode,
});

const testDay = (t: ExamTest) => (t.startAt ? new Date(t.startAt) : null);
const timeValue = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const questionCount = (t: ExamTest) => t.totalQuestions || t.plannedQuestions || 0;

export default function TestSchedulePage() {
  const { batches } = useData();
  const navigate = useNavigate();
  const today = new Date();
  const [tests, setTests] = useState<ExamTest[]>([]);
  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [selected, setSelected] = useState(dayKey(today));
  const [editing, setEditing] = useState<ExamTest | null>(null);
  const [form, setForm] = useState(() => emptyForm(dayKey(today)));
  const [busy, setBusy] = useState(false);

  const load = () =>
    listExamTestsForAdmin()
      .then(setTests)
      .catch((e) => toast.error(e?.message || "Could not load tests."));
  useEffect(() => {
    void load();
  }, []);

  const byDay = useMemo(() => groupByDay(tests, testDay), [tests]);
  const dayTests = (byDay[selected] || []).slice().sort((a, b) => a.startAt.localeCompare(b.startAt));
  const selectedDate = new Date(`${selected}T00:00:00`);
  const batchName = (id: string) => batches.find((b) => b.id === id)?.name || id;

  const pickDay = (key: string) => {
    setSelected(key);
    const d = new Date(`${key}T00:00:00`);
    setView({ year: d.getFullYear(), month: d.getMonth() });
    if (!editing) setForm((f) => ({ ...f, date: key }));
  };

  const reset = () => {
    setEditing(null);
    setForm(emptyForm(selected));
  };

  const startEdit = (t: ExamTest) => {
    const ids = getExamBatchIds(t);
    setEditing(t);
    setForm({
      batch: ids.length > 1 ? KEEP : ids[0] || "",
      name: t.title,
      questions: String(questionCount(t) || ""),
      duration: String(t.durationMinutes || ""),
      date: t.startAt ? dayKey(new Date(t.startAt)) : selected,
      start: timeValue(t.startAt),
      end: timeValue(t.endAt),
      monitoring: t.settings?.mobileMonitoring || "off",
    });
  };

  /** Picking an existing test name in the box reschedules that test instead of creating a twin. */
  const onName = (name: string) => {
    const match = tests.find((t) => t.title === name);
    if (match && match.id !== editing?.id) startEdit(match);
    else setForm((f) => ({ ...f, name }));
  };

  const submit = async () => {
    const start = combineDateTime(form.date, form.start);
    let end = combineDateTime(form.date, form.end);
    const duration = Number(form.duration);
    const planned = Number(form.questions);
    if (!form.batch) return toast.error("Choose a batch.");
    if (!form.name.trim()) return toast.error("Enter the test name.");
    if (!(planned >= 1)) return toast.error("Enter the number of questions.");
    if (!(duration >= 1)) return toast.error("Enter the duration in minutes.");
    if (!start || !end) return toast.error("Choose the test date and time.");
    // "10:00 PM – 12:10 AM" runs past midnight.
    if (end <= start) end = new Date(end.getTime() + 86_400_000);

    setBusy(true);
    try {
      const batchPatch = form.batch === KEEP ? {} : { batchId: form.batch, batchIds: [form.batch] };
      if (editing) {
        await updateExamTest(editing.id, {
          title: form.name.trim(),
          ...batchPatch,
          plannedQuestions: planned,
          durationMinutes: duration,
          startAt: start.toISOString(),
          endAt: end.toISOString(),
          settings: { ...editing.settings, mobileMonitoring: form.monitoring },
        });
        toast.success("Test schedule saved");
      } else {
        const id = await createExamTest({
          title: form.name.trim(),
          testType: "Unit Test",
          batchId: form.batch,
          batchIds: [form.batch],
          subject: "",
          partsMode: "single",
          instructions: "",
          startAt: start.toISOString(),
          endAt: end.toISOString(),
          durationMinutes: duration,
          plannedQuestions: planned,
          totalQuestions: 0,
          totalMarks: 0,
          defaultMarksPerQuestion: DEFAULT_MARKS_PER_QUESTION,
          negativeMarkPerWrong: 0,
          showAnswersAfter: "after_end",
          visibility: "BATCH",
          selectedStudentRecordIds: [],
          status: "draft",
          settings: { ...DEFAULT_EXAM_SETTINGS, accessMode: "both", mobileMonitoring: form.monitoring },
        });
        toast.success("Test scheduled as a draft. Add questions, then publish it so students can see it.", {
          action: { label: "Add questions", onClick: () => navigate(`/admin/tests/${id}/questions`) },
          duration: 9000,
        });
      }
      await load();
      pickDay(form.date);
      setEditing(null);
      setForm(emptyForm(form.date));
    } catch (e: any) {
      toast.error(e?.message || "Could not save the test.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (t: ExamTest) => {
    if (!window.confirm(`Delete "${t.title}" with its questions and results? This cannot be undone.`)) return;
    try {
      await deleteExamTest(t.id);
      if (editing?.id === t.id) reset();
      await load();
      toast.success("Test deleted");
    } catch (e: any) {
      toast.error(e?.message || "Could not delete the test.");
    }
  };

  const setMonitoring = (mode: MobileMonitoringMode) => setForm((f) => ({ ...f, monitoring: f.monitoring === mode ? "off" : mode }));

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[1fr_380px]">
      <KaPanel
        title="CBT Test – Schedule"
        icon={Monitor}
        action={
          <KaButton size="sm" icon={Plus} onClick={reset}>
            Schedule Test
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
            legend={[
              { color: "#4C1DB5", label: "Test Scheduled" },
              { color: "#DDD8F3", label: "No Test" },
            ]}
          />
          <div className="overflow-hidden rounded-xl border border-[#E6E2F6]">
            <div className="flex items-center justify-between bg-ka-lav px-3 py-2.5">
              <span className="flex items-center gap-2 text-sm font-bold text-ka-ink">
                <CalendarDays className="h-4 w-4 text-ka-purple" />
                {selectedDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })} (
                {selectedDate.toLocaleDateString("en-GB", { weekday: "long" })})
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
            {dayTests.length === 0 ? (
              <KaEmpty icon={Monitor} title="No test on this day" />
            ) : (
              <ul className="divide-y divide-slate-100">
                {dayTests.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 px-3 py-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF2FF] text-[#1D5FD6]">
                      <Monitor className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link to={`/admin/tests/${t.id}/dashboard`} className="block truncate text-sm font-bold text-ka-ink hover:text-ka-purple">
                        {t.title}
                      </Link>
                      <p className="text-xs text-slate-600">
                        {questionCount(t)} Questions | {t.durationMinutes} Minutes
                      </p>
                      <p className="flex items-center gap-1 text-xs text-slate-600">
                        <Clock className="h-3 w-3" />
                        {formatClock(t.startAt)} – {formatClock(t.endAt)}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">{formatExamBatchLabel(t, batches)}</p>
                    </div>
                    {t.status === "draft" && <KaBadge>Draft</KaBadge>}
                    <button type="button" aria-label={`Edit ${t.title}`} className="rounded p-1.5 text-ka-ink hover:bg-ka-lav" onClick={() => startEdit(t)}>
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label={`Delete ${t.title}`} className="rounded p-1.5 text-red-600 hover:bg-red-50" onClick={() => void remove(t)}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </KaPanel>

      <KaPanel tone="navy" title={editing ? "Edit CBT Test Schedule" : "Schedule CBT Test"} icon={Monitor}>
        <div className="space-y-3">
          <KaField label="Batch" required>
            <select className={kaInput} value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })}>
              <option value="">Select batch</option>
              {editing && getExamBatchIds(editing).length > 1 && <option value={KEEP}>Keep: {getExamBatchIds(editing).map(batchName).join(", ")}</option>}
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </KaField>
          <KaField label="Test Name" required hint="Pick an existing test to reschedule it, or type a new name.">
            <input className={kaInput} list="ka-test-names" value={form.name} onChange={(e) => onName(e.target.value)} placeholder="Unit Test 03 – Statistics" />
            <datalist id="ka-test-names">
              {tests.map((t) => (
                <option key={t.id} value={t.title} />
              ))}
            </datalist>
          </KaField>
          <KaField label="No. of Questions" required>
            <input type="number" min={1} className={kaInput} value={form.questions} onChange={(e) => setForm({ ...form, questions: e.target.value })} />
          </KaField>
          <KaField label="Duration (Minutes)" required>
            <input type="number" min={1} className={kaInput} value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} />
          </KaField>
          <KaField label="Test Date" required>
            <input type="date" className={kaInput} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </KaField>
          <div>
            <p className="mb-1 text-[12px] font-bold text-slate-800">
              Test Time<span className="text-red-600">*</span>
            </p>
            <div className="flex items-center gap-2">
              <input type="time" aria-label="Test start time" className={kaInput} value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
              <span>–</span>
              <input type="time" aria-label="Test end time" className={kaInput} value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} />
            </div>
          </div>
          <fieldset>
            <legend className="mb-1 text-[12px] font-bold text-slate-800">Test Settings</legend>
            <div className="space-y-1 rounded-lg bg-[#F6F4FD] p-2">
              {(
                [
                  ["required", "Live Monitoring (Student Video ON – Mandatory)", "The laptop test starts only after the phone camera is connected, and pauses if it drops."],
                  ["optional", "Student Video – Optional (ON/OFF by Student)", "Students may connect the phone camera; the test is never blocked."],
                ] as const
              ).map(([mode, label, help]) => (
                <label key={mode} className={cn("flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-[12px] font-semibold", form.monitoring === mode && "bg-white")}>
                  <input type="checkbox" className="h-4 w-4 accent-[#4C1DB5]" checked={form.monitoring === mode} onChange={() => setMonitoring(mode)} />
                  <span className="flex-1">{label}</span>
                  <span title={help}>
                    <Info className="h-3.5 w-3.5 text-slate-500" />
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <KaButton variant="soft" onClick={reset}>
              Cancel
            </KaButton>
            <KaButton icon={CalendarDays} disabled={busy} onClick={() => void submit()}>
              {editing ? "Save Changes" : "Schedule Test"}
            </KaButton>
          </div>
        </div>
      </KaPanel>
    </div>
  );
}

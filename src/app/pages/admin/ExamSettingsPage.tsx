import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import BatchCheckList from "../../components/exams/BatchCheckList";
import { QuestionMarksSelect } from "../../components/exams/QuestionMarksSelect";
import { WizardFooter, WizardLabel, WizardPage, WizardSection } from "../../components/exams/WizardUi";
import { KaButton, kaInput } from "../../components/ka/ui";
import { useData } from "../../context/DataContext";
import { subjectOptions } from "../../features/classContent/subjects";
import { getExamTest, updateExamTest } from "../../features/exams/examApi";
import { getExamBatchIds, normalizeExamBatchFields } from "../../features/exams/examBatchUtils";
import {
  DEFAULT_MARKS_PER_QUESTION,
  normalizeQuestionMarks,
  type QuestionMarkOption,
} from "../../features/exams/examMarks";
import { sha256Base64 } from "../../features/exams/password";
import { applySystemExamSettingLocks, getEffectiveExamSettings } from "../../features/exams/settings";
import { EXAM_TEST_TYPES, type ExamAdvancedSettings, type ExamTest } from "../../features/exams/types";
import { ArrowLeft, ArrowRight, CalendarDays, Clock, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";

// ── date helpers ──────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Minutes between two local date + time pairs, or null when incomplete or not after each other. */
function minutesBetween(date: string, start: string, endDate: string, end: string): number | null {
  if (!date || !start || !end) return null;
  const ms = new Date(`${endDate || date}T${end}`).getTime() - new Date(`${date}T${start}`).getTime();
  return Number.isFinite(ms) && ms > 0 ? Math.round(ms / 60000) : null;
}

function clock(time: string): string {
  if (!time) return "";
  return new Date(`2000-01-01T${time}`)
    .toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

const NEGATIVE_OPTIONS = ["0.25", "0.33", "0.5", "1"];

// ── types ─────────────────────────────────────────────────────────────────────

type FormState = {
  title: string;
  testType: string;
  subject: string;
  batchIds: string[];
  testDate: string;
  startTime: string;
  /** Empty = the test closes on the test date. */
  endDate: string;
  endTime: string;
  /** true = the time limit is typed by hand instead of following start–end. */
  customDuration: boolean;
  durationMinutes: string;
  defaultMarksPerQuestion: QuestionMarkOption;
  negative: string;
  passcode: string;
  isPublicTest: boolean;
  settings: Required<ExamAdvancedSettings>;
};

function toForm(t: ExamTest): FormState {
  const hasSchedule = t.scheduleSet !== false && Boolean(t.startAt && t.endAt);
  const start = hasSchedule ? new Date(t.startAt) : null;
  const end = hasSchedule ? new Date(t.endAt) : null;
  const testDate = start ? localDate(start) : "";
  const startTime = start ? localTime(start) : "";
  const endDate = end && localDate(end) !== testDate ? localDate(end) : "";
  const endTime = end ? localTime(end) : "";
  const window = minutesBetween(testDate, startTime, endDate, endTime);
  return {
    title: t.title || "",
    testType: t.testType || EXAM_TEST_TYPES[0],
    subject: t.subject || "",
    batchIds: getExamBatchIds(t),
    testDate,
    startTime,
    endDate,
    endTime,
    customDuration: window !== null && window !== (t.durationMinutes || 0),
    durationMinutes: String(t.durationMinutes || 60),
    defaultMarksPerQuestion: normalizeQuestionMarks(
      t.defaultMarksPerQuestion,
      DEFAULT_MARKS_PER_QUESTION,
    ) as QuestionMarkOption,
    negative: String(t.negativeMarkPerWrong || 0),
    passcode: "",
    isPublicTest: t.isPublicTest !== false,
    settings: getEffectiveExamSettings(t),
  };
}

// ── component ─────────────────────────────────────────────────────────────────

export default function ExamSettingsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const testId = id || "";
  // ?step=basics (wizard step 1) | ?step=settings (wizard step 3) | none = both.
  const [searchParams] = useSearchParams();
  const stepParam = searchParams.get("step");
  const step: "basics" | "settings" | "all" =
    stepParam === "basics" || stepParam === "settings" ? stepParam : "all";
  const showBasics = step !== "settings";
  const showRest = step !== "basics";
  const { batches } = useData();
  const [test, setTest] = useState<ExamTest | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [showPasscode, setShowPasscode] = useState(false);
  const [customNegative, setCustomNegative] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    if (!testId) return;
    setLoading(true);
    setLoadError("");
    try {
      const t = await getExamTest(testId);
      if (!t) return;
      const next = toForm(t);
      setTest(t);
      setForm(next);
      setCustomNegative(next.negative !== "0" && !NEGATIVE_OPTIONS.includes(next.negative));
    } catch (e: any) {
      console.error(e);
      setLoadError(e?.message || "Could not load test settings.");
    } finally {
      setLoading(false);
    }
  }, [testId]);

  useEffect(() => {
    void load();
  }, [load]);

  const patch = (partial: Partial<FormState>) =>
    setForm((prev) => (prev ? { ...prev, ...partial } : prev));
  const patchSettings = (partial: Partial<ExamAdvancedSettings>) =>
    setForm((prev) => (prev ? { ...prev, settings: { ...prev.settings, ...partial } } : prev));

  if (loading) return <div className="py-8 text-center text-sm text-slate-500">Loading settings…</div>;
  if (loadError) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        <span>{loadError}</span>
        <KaButton variant="outline" size="sm" onClick={() => void load()}>
          Retry
        </KaButton>
      </div>
    );
  }
  if (!form || !test) return <div className="py-8 text-center text-sm text-slate-500">Test not found.</div>;

  const windowMinutes = minutesBetween(form.testDate, form.startTime, form.endDate, form.endTime);
  const duration = form.customDuration
    ? Math.max(1, parseInt(form.durationMinutes || "60", 10) || 60)
    : windowMinutes;

  /** Writes the fields of the visible step. Returns false when something is missing. */
  const save = async (): Promise<boolean> => {
    const updates: Partial<ExamTest> & { accessPasswordHash?: string } = {};

    if (showBasics) {
      if (!form.title.trim()) {
        alert("Test name is required.");
        return false;
      }
      let batchFields: { batchId: string; batchIds: string[] };
      try {
        batchFields = normalizeExamBatchFields(form.batchIds);
      } catch {
        alert("Select at least one batch.");
        return false;
      }
      Object.assign(updates, {
        title: form.title.trim(),
        testType: form.testType,
        subject: form.subject.trim(),
        batchId: batchFields.batchId,
        batchIds: batchFields.batchIds,
      });
    }

    if (showRest) {
      if (!form.testDate || !form.startTime || !form.endTime) {
        alert("Choose the test date, start time and end time.");
        return false;
      }
      if (windowMinutes === null || duration === null) {
        alert("End time must be after the start time.");
        return false;
      }
      if (!form.passcode.trim() && !test.accessPasswordHash) {
        alert("Set a passcode — every test requires one.");
        return false;
      }
      const negative = Math.max(0, parseFloat(form.negative || "0") || 0);
      Object.assign(updates, {
        startAt: new Date(`${form.testDate}T${form.startTime}`).toISOString(),
        endAt: new Date(`${form.endDate || form.testDate}T${form.endTime}`).toISOString(),
        scheduleSet: true,
        durationMinutes: duration,
        defaultMarksPerQuestion: form.defaultMarksPerQuestion,
        negativeMarkPerWrong: negative,
        showAnswersAfter: test.showAnswersAfter || "after_end",
        visibility: "BATCH",
        selectedStudentRecordIds: [],
        isPublicTest: form.isPublicTest,
        settings: applySystemExamSettingLocks({
          ...form.settings,
          negativeMarkingEnabled: negative > 0,
          accessMode: "both",
          allowedIdentifiers: [],
          allowedEmails: [],
        }),
      });
      if (form.passcode.trim()) {
        updates.accessPasswordHash = await sha256Base64(form.passcode.trim());
      }
    }

    setSaving(true);
    setSaved(false);
    try {
      await updateExamTest(testId, updates);
      setTest((prev) => (prev ? { ...prev, ...updates } : prev));
      patch({ passcode: "" });
      setSaved(true);
      return true;
    } catch (e) {
      console.error(e);
      alert("Could not save the test. Please try again.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveThen = async (path: string) => {
    if (await save()) navigate(path);
  };

  const basics = (
    <WizardSection title="Basic Details">
      <label className="block">
        <WizardLabel required>Test Name</WizardLabel>
        <input
          className={kaInput}
          value={form.title}
          onChange={(e) => patch({ title: e.target.value })}
          placeholder="e.g. Unit Test 03 – Statistics"
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <WizardLabel required>Test Type</WizardLabel>
          <select className={kaInput} value={form.testType} onChange={(e) => patch({ testType: e.target.value })}>
            {[...new Set<string>([...EXAM_TEST_TYPES, form.testType])].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <WizardLabel required>Subject</WizardLabel>
          <select className={kaInput} value={form.subject} onChange={(e) => patch({ subject: e.target.value })}>
            <option value="">Select subject</option>
            {[...new Set([...subjectOptions(batches, form.batchIds), ...(form.subject ? [form.subject] : [])])].map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </select>
        </label>
      </div>
      <div>
        <WizardLabel required>Batches</WizardLabel>
        <BatchCheckList batches={batches} selected={form.batchIds} onChange={(batchIds) => patch({ batchIds })} />
      </div>
    </WizardSection>
  );

  const rest = (
    <>
      <WizardSection title="Test Settings">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block">
              <WizardLabel>Negative Marking</WizardLabel>
              <select
                className={kaInput}
                value={customNegative ? "custom" : form.negative}
                onChange={(e) => {
                  setCustomNegative(e.target.value === "custom");
                  if (e.target.value !== "custom") patch({ negative: e.target.value });
                }}
              >
                <option value="0">No</option>
                {NEGATIVE_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n} mark per wrong answer
                  </option>
                ))}
                <option value="custom">Other value…</option>
              </select>
            </label>
            {customNegative && (
              <input
                type="number"
                min={0}
                step={0.05}
                aria-label="Marks deducted per wrong answer"
                className={`${kaInput} mt-2`}
                value={form.negative}
                onChange={(e) => patch({ negative: e.target.value })}
              />
            )}
          </div>
          <div>
            <label className="block">
              <WizardLabel required>Test Passcode</WizardLabel>
              <span className="relative block">
                <Lock className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ka-purple" />
                <input
                  type={showPasscode ? "text" : "password"}
                  autoComplete="off"
                  className={`${kaInput} px-9`}
                  value={form.passcode}
                  onChange={(e) => patch({ passcode: e.target.value })}
                  placeholder={test.accessPasswordHash ? "Set (type to change)" : "Set passcode"}
                />
                <button
                  type="button"
                  aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ka-ink"
                  onClick={() => setShowPasscode((v) => !v)}
                >
                  {showPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>
          </div>
        </div>
      </WizardSection>

      <WizardSection title="Schedule" icon={CalendarDays}>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <WizardLabel required>Test Date</WizardLabel>
            <input type="date" className={kaInput} value={form.testDate} onChange={(e) => patch({ testDate: e.target.value })} />
          </label>
          <label className="block">
            <WizardLabel required>Start Time</WizardLabel>
            <input type="time" className={kaInput} value={form.startTime} onChange={(e) => patch({ startTime: e.target.value })} />
          </label>
          <label className="block">
            <WizardLabel required>End Time</WizardLabel>
            <input type="time" className={kaInput} value={form.endTime} onChange={(e) => patch({ endTime: e.target.value })} />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-lg bg-ka-lav px-3 py-2 text-[13px] text-ka-ink">
          <Clock className="h-4 w-4 text-ka-purple" />
          {duration === null ? (
            <span>Choose the date and times to see the test duration.</span>
          ) : (
            <span>
              Test Duration : <b>{duration} Minutes</b> ({clock(form.startTime)} – {clock(form.endTime)}
              {form.endDate && ` on ${form.endDate}`})
            </span>
          )}
        </div>
      </WizardSection>

      <WizardSection title="Monitoring & Access" icon={ShieldCheck} className="space-y-2">
        <CheckRow
          label="Live Video Monitoring (Student App)"
          title="Students pair their phone camera in the KA Learning app by scanning a QR code."
          checked={form.settings.mobileMonitoring !== "off"}
          onChange={(v) => patchSettings({ mobileMonitoring: v ? "required" : "off" })}
        />
        <CheckRow
          label="Laptop CBT Access Only"
          title="Blocks phones and tablets from opening this test."
          checked={form.settings.laptopOnly === true}
          onChange={(v) => patchSettings({ laptopOnly: v })}
        />
        <CheckRow label="Require Passcode / Hall Ticket" title="Always on: every test needs the passcode above." checked disabled />
        <CheckRow
          label="Download Response Sheet with Explanation"
          title="Shown on the student's response sheet once answers are released."
          checked={form.settings.responseSheetExplanation === true}
          onChange={(v) => patchSettings({ responseSheetExplanation: v })}
        />
      </WizardSection>

      <details className="rounded-xl border border-[#E1DCF5] bg-white shadow-sm">
        <summary className="cursor-pointer px-4 py-2.5 text-sm font-bold text-ka-ink">Advanced options</summary>
        <div className="space-y-4 border-t border-[#E1DCF5] p-4">
          {form.settings.mobileMonitoring !== "off" && (
            <div className="space-y-1.5">
              <WizardLabel>Phone monitoring mode</WizardLabel>
              {(
                [
                  ["required", "Mandatory — the test pauses if the phone disconnects"],
                  ["optional", "Optional — students may pair, nothing is blocked"],
                ] as const
              ).map(([mode, text]) => (
                <label key={mode} className="flex cursor-pointer items-center gap-2 text-[13px]">
                  <input
                    type="radio"
                    name="mobile-monitoring-mode"
                    className="accent-ka-purple"
                    checked={form.settings.mobileMonitoring === mode}
                    onChange={() => patchSettings({ mobileMonitoring: mode })}
                  />
                  {text}
                </label>
              ))}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <WizardLabel>Window closes on another day</WizardLabel>
              <input
                type="date"
                className={kaInput}
                min={form.testDate}
                value={form.endDate}
                onChange={(e) => patch({ endDate: e.target.value === form.testDate ? "" : e.target.value })}
              />
            </label>
            <div>
              <CheckRow
                label="Different time limit per student"
                checked={form.customDuration}
                onChange={(v) =>
                  patch({ customDuration: v, durationMinutes: String(windowMinutes ?? form.durationMinutes) })
                }
              />
              {form.customDuration && (
                <input
                  type="number"
                  min={1}
                  aria-label="Time limit in minutes"
                  className={`${kaInput} mt-2`}
                  value={form.durationMinutes}
                  onChange={(e) => patch({ durationMinutes: e.target.value })}
                />
              )}
            </div>
          </div>

          <QuestionMarksSelect
            value={form.defaultMarksPerQuestion}
            onChange={(v) => patch({ defaultMarksPerQuestion: v })}
            hint="Default marks applied when you add a new question."
          />
          <CheckRow
            label="Show all questions on one page"
            title="Off = one question per page."
            checked={form.settings.paginationMode === "all_on_one_page"}
            onChange={(v) => patchSettings({ paginationMode: v ? "all_on_one_page" : "one_per_page" })}
          />
          <CheckRow
            label="Randomize question order"
            checked={form.settings.randomizeQuestionOrder}
            onChange={(v) => patchSettings({ randomizeQuestionOrder: v })}
          />
          <CheckRow
            label="Allow blank answers"
            checked={form.settings.allowBlankAnswers}
            onChange={(v) => patchSettings({ allowBlankAnswers: v })}
          />
          <CheckRow
            label="Show in Public CBT Mock Test Portal"
            title="Registered candidates can take this test from /public/dashboard."
            checked={form.isPublicTest}
            onChange={(v) => patch({ isPublicTest: v })}
          />
        </div>
      </details>
    </>
  );

  if (step === "all") {
    return (
      <div className="mx-auto max-w-3xl space-y-4 pb-8">
        {basics}
        {rest}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {saved && <span className="text-sm font-semibold text-green-700">Saved</span>}
          <KaButton variant="outline" size="lg" onClick={() => navigate(`/admin/tests/${testId}/questions`)}>
            Questions
          </KaButton>
          <KaButton size="lg" onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : "Save Settings"}
          </KaButton>
        </div>
      </div>
    );
  }

  return (
    <WizardPage current={step === "basics" ? 1 : 3} testId={testId} published={test.status === "published"}>
      {step === "basics" ? basics : rest}
      <WizardFooter
        left={
          <KaButton
            variant="outline"
            size="lg"
            onClick={() => navigate(step === "basics" ? "/admin/tests" : `/admin/tests/${testId}/questions`)}
            disabled={saving}
          >
            {step === "settings" && <ArrowLeft className="h-4 w-4" />}
            {step === "basics" ? "Cancel" : "Back"}
          </KaButton>
        }
        right={
          <KaButton
            size="lg"
            onClick={() =>
              void saveThen(`/admin/tests/${testId}/${step === "basics" ? "questions" : "publish"}`)
            }
            disabled={saving}
          >
            {saving ? "Saving…" : step === "basics" ? "Next: Add Questions" : "Next: Review"}
            {!saving && <ArrowRight className="h-4 w-4" />}
          </KaButton>
        }
      />
    </WizardPage>
  );
}

function CheckRow({
  label,
  title,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  title?: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}) {
  return (
    <label title={title} className="flex cursor-pointer items-center gap-2.5 text-[13px] font-medium text-ka-ink">
      <input
        type="checkbox"
        className="h-4 w-4 accent-ka-purple"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.checked)}
      />
      {label}
    </label>
  );
}

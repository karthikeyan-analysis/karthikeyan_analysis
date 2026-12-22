import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import ExamWizardStepper from "../../components/exams/ExamWizardStepper";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select";
import { useData } from "../../context/DataContext";
import { Button } from "../../components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Checkbox } from "../../components/ui/checkbox";
import { QuestionMarksSelect } from "../../components/exams/QuestionMarksSelect";
import {
  DEFAULT_MARKS_PER_QUESTION,
  normalizeQuestionMarks,
  type QuestionMarkOption,
} from "../../features/exams/examMarks";
import { sha256Base64 } from "../../features/exams/password";
import { getExamTest, updateExamTest } from "../../features/exams/examApi";
import {
  applySystemExamSettingLocks,
  getEffectiveExamSettings,
} from "../../features/exams/settings";
import ExamBatchAssignmentFields, {
  inferExamBatchMode,
  type ExamBatchMode,
} from "../../components/exams/ExamBatchAssignmentFields";
import {
  formatExamBatchLabel,
  getExamBatchIds,
  normalizeExamBatchFields,
} from "../../features/exams/examBatchUtils";
import {
  EXAM_TEST_TYPES,
  type ExamAdvancedSettings,
  type ExamTest,
} from "../../features/exams/types";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff } from "lucide-react";

// ── datetime-local helpers ────────────────────────────────────────────────────

function toDatetimeLocal(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocal(value: string): string {
  if (!value) return "";
  return new Date(value).toISOString();
}

// ── types ─────────────────────────────────────────────────────────────────────

type FormState = {
  title: string;
  testType: string;
  subject: string;
  batchMode: ExamBatchMode;
  batchIds: string[];
  startAt: string;
  endAt: string;
  durationMinutes: string;
  defaultMarksPerQuestion: QuestionMarkOption;
  negativeMarkPerWrong: string;
  passcode: string;
  isPublicTest: boolean;
  settings: Required<ExamAdvancedSettings>;
};

// ── component ─────────────────────────────────────────────────────────────────

export default function ExamSettingsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const testId = id || "";
  const [showPasscode, setShowPasscode] = useState(false);
  // ?step=basics (wizard step 1) | ?step=settings (wizard step 3) | none = full page.
  const [searchParams] = useSearchParams();
  const stepParam = searchParams.get("step");
  const step: "basics" | "settings" | "all" =
    stepParam === "basics" || stepParam === "settings" ? stepParam : "all";
  const showBasics = step === "basics" || step === "all";
  const showRest = step === "settings" || step === "all";
  const { students, batches } = useData();
  const [test, setTest] = useState<ExamTest | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saved" | "error">(
    "idle",
  );
  const [form, setForm] = useState<FormState | null>(null);

  const loadSettings = async () => {
    if (!testId) return;
    setLoading(true);
    setLoadError("");
    try {
      const t = await getExamTest(testId);
      if (!t) return;
      const settings = getEffectiveExamSettings(t);
      setTest(t);
      setForm({
        title: t.title || "",
        testType: t.testType || EXAM_TEST_TYPES[0],
        subject: t.subject || "",
        batchMode: inferExamBatchMode(getExamBatchIds(t)),
        batchIds: getExamBatchIds(t),
        startAt: toDatetimeLocal(t.startAt),
        endAt: toDatetimeLocal(t.endAt),
        durationMinutes: String(t.durationMinutes || 60),
        defaultMarksPerQuestion: normalizeQuestionMarks(
          t.defaultMarksPerQuestion,
          DEFAULT_MARKS_PER_QUESTION,
        ) as QuestionMarkOption,
        negativeMarkPerWrong: String(t.negativeMarkPerWrong || 0),
        passcode: "",
        isPublicTest: t.isPublicTest !== false,
        settings,
      });
    } catch (e: any) {
      console.error(e);
      setLoadError(e?.message || "Could not load test settings.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!testId) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setLoadError("");
      try {
        const t = await getExamTest(testId);
        if (!t || cancelled) return;
        const settings = getEffectiveExamSettings(t);
        setTest(t);
        setForm({
          title: t.title || "",
          testType: t.testType || EXAM_TEST_TYPES[0],
          subject: t.subject || "",
          batchMode: inferExamBatchMode(getExamBatchIds(t)),
          batchIds: getExamBatchIds(t),
          startAt: toDatetimeLocal(t.startAt),
          endAt: toDatetimeLocal(t.endAt),
          durationMinutes: String(t.durationMinutes || 60),
          defaultMarksPerQuestion: normalizeQuestionMarks(
            t.defaultMarksPerQuestion,
            DEFAULT_MARKS_PER_QUESTION,
          ) as QuestionMarkOption,
          negativeMarkPerWrong: String(t.negativeMarkPerWrong || 0),
          passcode: "",
          isPublicTest: t.isPublicTest !== false,
          settings,
        });
      } catch (e: any) {
        console.error(e);
        if (!cancelled) {
          setLoadError(e?.message || "Could not load test settings.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [testId]);

  const batchStudentCount = useMemo(() => {
    if (!form) return 0;
    const ids = new Set(form.batchIds);
    return students.filter((s) => s.batchId && ids.has(s.batchId)).length;
  }, [form, students]);

  const selectedBatchLabel = useMemo(() => {
    if (!form) return "—";
    return formatExamBatchLabel(
      { batchId: form.batchIds[0] || "", batchIds: form.batchIds },
      batches,
    );
  }, [form, batches]);

  const windowMinutes = form ? minutesBetween(form.startAt, form.endAt) : null;

  const patch = (partial: Partial<FormState>) =>
    setForm((prev) => (prev ? { ...prev, ...partial } : prev));

  const patchSettings = (partial: Partial<ExamAdvancedSettings>) =>
    setForm((prev) =>
      prev ? { ...prev, settings: { ...prev.settings, ...partial } } : prev,
    );

  /** True only when the last save() finished successfully (used by Next / Back buttons). */
  const lastSaveOk = useRef(false);

  const saveThen = async (path: string) => {
    await save();
    if (lastSaveOk.current) navigate(path);
  };

  const save = async () => {
    lastSaveOk.current = false;
    if (!form || !test) return;
    if (!form.title.trim()) {
      alert("Test name is required.");
      return;
    }

    let batchFields: { batchId: string; batchIds: string[] };
    try {
      batchFields = normalizeExamBatchFields(form.batchIds);
    } catch {
      alert("Select at least one batch.");
      return;
    }

    if (!form.startAt) {
      alert("Set a start date for the exam window.");
      return;
    }
    if (!form.endAt) {
      alert("Set an end date for the exam window.");
      return;
    }

    const startAt = fromDatetimeLocal(form.startAt);
    const endAt = fromDatetimeLocal(form.endAt);

    if (new Date(endAt) <= new Date(startAt)) {
      alert("End date must be after the start date.");
      return;
    }

    // The passcode is chosen in step 3; the Basics step does not need it yet.
    if (step !== "basics" && form.passcode.trim() === "" && !test.accessPasswordHash) {
      alert("Set a passcode — every test requires one.");
      return;
    }

    const settings: ExamAdvancedSettings = applySystemExamSettingLocks({
      ...form.settings,
      accessMode: "both",
      allowedIdentifiers: [],
      allowedEmails: [],
    });

    setSaving(true);
    setSaveStatus("idle");
    try {
      const updates: Partial<ExamTest> = {
        title: form.title.trim(),
        testType: form.testType,
        subject: form.subject.trim(),
        batchId: batchFields.batchId,
        batchIds: batchFields.batchIds,
        startAt,
        endAt,
        durationMinutes: Math.max(
          1,
          parseInt(form.durationMinutes || "60", 10) || 60,
        ),
        defaultMarksPerQuestion: form.defaultMarksPerQuestion,
        negativeMarkPerWrong: form.settings.negativeMarkingEnabled
          ? Math.max(0, parseFloat(form.negativeMarkPerWrong || "0") || 0)
          : 0,
        showAnswersAfter: test.showAnswersAfter || "after_end",
        visibility: "BATCH",
        selectedStudentRecordIds: [],
        isPublicTest: form.isPublicTest,
        settings,
      };

      if (form.passcode.trim()) {
        (
          updates as Partial<ExamTest> & { accessPasswordHash?: string }
        ).accessPasswordHash = await sha256Base64(form.passcode.trim());
      }

      await updateExamTest(
        testId,
        updates as Partial<ExamTest> & { accessPasswordHash?: string | null },
      );
      setTest((prev) => (prev ? { ...prev, ...updates } : prev));
      patch({ passcode: "" });
      lastSaveOk.current = true;
      setSaveStatus("saved");
      setTimeout(() => setSaveStatus("idle"), 3000);
    } catch (e) {
      console.error(e);
      setSaveStatus("error");
    } finally {
      setSaving(false);
    }
  };

  if (loading)
    return (
      <div className="text-sm text-slate-500 py-8 text-center">
        Loading settings…
      </div>
    );
  if (loadError)
    return (
      <Card>
        <CardContent className="pt-6 flex flex-wrap items-center justify-between gap-3 text-sm text-rose-700">
          <span>{loadError}</span>
          <Button size="sm" variant="outline" onClick={() => void loadSettings()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  if (!form || !test)
    return (
      <div className="text-sm text-slate-500 py-8 text-center">
        Test not found.
      </div>
    );

  return (
    <div className="space-y-6">
      {step !== "all" && (
        <ExamWizardStepper current={step === "basics" ? 1 : 3} testId={testId} />
      )}

      {/* ── Sticky header bar ── */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <p className="text-sm font-semibold text-slate-900">Setup Test</p>
          <p className="text-xs text-slate-500">
            {test.title} · {selectedBatchLabel} · {batchStudentCount} student
            {batchStudentCount === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {saveStatus === "saved" && (
            <span className="flex items-center gap-1 text-xs text-emerald-600">
              <CheckCircle2 className="w-4 h-4" /> Saved
            </span>
          )}
          {saveStatus === "error" && (
            <span className="flex items-center gap-1 text-xs text-rose-600">
              <AlertCircle className="w-4 h-4" /> Save failed
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/admin/tests/${testId}/questions`)}
          >
            Go to Questions
          </Button>
          <Button
            size="sm"
            className="bg-indigo-600 hover:bg-indigo-700"
            onClick={() => void save()}
            disabled={saving}
          >
            {saving ? "Saving…" : "Save Settings"}
          </Button>
        </div>
      </div>

      {/* ── 1. Basic Info ── */}
      {showBasics && (
      <Section title="Basic Details">
        <Field label="Test Name" required>
          <Input
            value={form.title}
            onChange={(e) => patch({ title: e.target.value })}
            placeholder="e.g. Unit Test 03 – Statistics"
          />
        </Field>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Test Type" required>
            <Select
              value={form.testType}
              onValueChange={(v) => patch({ testType: v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select test type" />
              </SelectTrigger>
              <SelectContent>
                {[
                  ...new Set<string>([
                    ...EXAM_TEST_TYPES,
                    ...(form.testType ? [form.testType] : []),
                  ]),
                ].map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label="Subject">
            <Input
              value={form.subject}
              onChange={(e) => patch({ subject: e.target.value })}
              placeholder="e.g. Statistics"
            />
          </Field>
        </div>

        <ExamBatchAssignmentFields
          batches={batches.map((b) => ({ id: b.id, name: b.name }))}
          mode={form.batchMode}
          batchIds={form.batchIds}
          onModeChange={(batchMode) => patch({ batchMode })}
          onBatchIdsChange={(batchIds) =>
            patch({ batchIds, batchMode: inferExamBatchMode(batchIds) })
          }
        />
        <div className="text-right text-xs font-semibold text-indigo-700">
          Selected: {form.batchIds.length} Batch{form.batchIds.length === 1 ? "" : "es"}
        </div>
      </Section>
      )}

      {showRest && (
      <>
      {/* ── 2. Exam Window ── */}
      <Section
        title="Schedule"
        description="When students are allowed to open and start this exam. Outside this window it shows as Upcoming or Closed."
      >
        <div className="grid grid-cols-2 gap-4">
          <Field label="Start date & time" required>
            <Input
              type="datetime-local"
              value={form.startAt}
              onChange={(e) => patch({ startAt: e.target.value })}
            />
          </Field>
          <Field label="End date & time" required>
            <Input
              type="datetime-local"
              value={form.endAt}
              onChange={(e) => patch({ endAt: e.target.value })}
            />
          </Field>
        </div>

        <Field
          label="Time limit (minutes)"
          hint="Duration each student gets once they press Start."
        >
          <Input
            type="number"
            min={1}
            value={form.durationMinutes}
            onChange={(e) => patch({ durationMinutes: e.target.value })}
            className="max-w-[140px]"
          />
        </Field>

        {windowMinutes !== null && (
          <div className="rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
            Exam window: <b>{windowMinutes} minutes</b> ({formatClock(form.startAt)} – {formatClock(form.endAt)})
            {windowMinutes !== parseInt(form.durationMinutes || "0", 10) && (
              <button
                type="button"
                className="ml-3 font-semibold text-indigo-700 underline"
                onClick={() => patch({ durationMinutes: String(windowMinutes) })}
              >
                Use {windowMinutes} min as the time limit
              </button>
            )}
          </div>
        )}
      </Section>

      {/* ── 3. Questions ── */}
      <Section title="Questions">
        <QuestionMarksSelect
          value={form.defaultMarksPerQuestion}
          onChange={(v) => patch({ defaultMarksPerQuestion: v })}
          hint="Default marks applied when you add a new question."
        />

        <Toggle
          label="Show all questions on one page"
          description="Off = one question per page (recommended for long exams)."
          checked={form.settings.paginationMode === "all_on_one_page"}
          onChange={(v) =>
            patchSettings({
              paginationMode: v ? "all_on_one_page" : "one_per_page",
            })
          }
        />

        <Toggle
          label="Randomize question order"
          description="Each student gets questions in a different order."
          checked={form.settings.randomizeQuestionOrder}
          onChange={(v) => patchSettings({ randomizeQuestionOrder: v })}
        />

        <Toggle
          label="Allow blank answers"
          description="Students can submit without answering every question."
          checked={form.settings.allowBlankAnswers}
          onChange={(v) => patchSettings({ allowBlankAnswers: v })}
        />

        <Toggle
          label="Negative marking"
          description="Deduct marks for wrong answers."
          checked={form.settings.negativeMarkingEnabled}
          onChange={(v) => patchSettings({ negativeMarkingEnabled: v })}
        />

        {form.settings.negativeMarkingEnabled && (
          <Field label="Marks deducted per wrong answer">
            <Input
              type="number"
              min={0}
              step={0.25}
              value={form.negativeMarkPerWrong}
              onChange={(e) => patch({ negativeMarkPerWrong: e.target.value })}
              className="max-w-[140px]"
            />
          </Field>
        )}
      </Section>

      {/* ── 4. Access ── */}
      <Section
        title="Access & Passcode"
        description="Enrolled students and unenrolled students using the join link must enter the passcode before starting."
      >
        <Field
          label="Passcode"
          hint={
            test.accessPasswordHash
              ? "A passcode is set. Enter a new one only to change it."
              : undefined
          }
        >
          <div className="relative max-w-xs">
            <Input
              type={showPasscode ? "text" : "password"}
              value={form.passcode}
              onChange={(e) => patch({ passcode: e.target.value })}
              placeholder={
                test.accessPasswordHash
                  ? "Leave blank to keep current passcode"
                  : "Set passcode"
              }
              className="pr-10"
            />
            <button
              type="button"
              aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
              onClick={() => setShowPasscode((v) => !v)}
            >
              {showPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>

        <Toggle
          label="Show in Public CBT Mock Test Portal"
          description="When enabled, registered candidates logging in with their Hall Ticket username and passcode can see and take this test from /public/dashboard."
          checked={form.isPublicTest}
          onChange={(v) => patch({ isPublicTest: v })}
        />
      </Section>

      {/* ── Monitoring & Access ── */}
      <Section
        title="Monitoring & Access"
        description="How students are supervised and where they may take this test."
      >
        <Toggle
          label="Live Video Monitoring (Student App)"
          description="Students pair their phone camera in the KA Learning app by scanning a QR code. The test cannot start until the phone is verified."
          checked={form.settings.mobileMonitoring !== "off"}
          onChange={(v) => patchSettings({ mobileMonitoring: v ? "required" : "off" })}
        />
        {form.settings.mobileMonitoring !== "off" && (
          <div className="ml-7 flex flex-wrap gap-4 text-sm">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="mobile-monitoring-mode"
                checked={form.settings.mobileMonitoring === "required"}
                onChange={() => patchSettings({ mobileMonitoring: "required" })}
              />
              Mandatory — the test pauses if the phone disconnects
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="mobile-monitoring-mode"
                checked={form.settings.mobileMonitoring === "optional"}
                onChange={() => patchSettings({ mobileMonitoring: "optional" })}
              />
              Optional — students may pair, nothing is blocked
            </label>
          </div>
        )}

        <Toggle
          label="Laptop CBT Access Only"
          description="Blocks phones and tablets from opening this test. Students must use a laptop or desktop."
          checked={form.settings.laptopOnly === true}
          onChange={(v) => patchSettings({ laptopOnly: v })}
        />

        <label className="flex items-start gap-3 opacity-80">
          <Checkbox checked disabled className="mt-0.5" />
          <div>
            <p className="text-sm font-medium text-slate-800">Require Passcode / Hall Ticket</p>
            <p className="text-xs text-slate-500">Always on: every test needs the passcode above.</p>
          </div>
        </label>

        <Toggle
          label="Download Response Sheet with Explanation"
          description="Prints each question's explanation (added in the question editor) on the student's response sheet. Shown only once answers are released."
          checked={form.settings.responseSheetExplanation === true}
          onChange={(v) => patchSettings({ responseSheetExplanation: v })}
        />
      </Section>
      </>
      )}

      {/* ── Footer ── */}
      {step === "basics" ? (
        <div className="flex justify-between gap-2 pb-8">
          <Button variant="outline" onClick={() => navigate("/admin/tests")} disabled={saving}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Cancel
          </Button>
          <Button
            className="bg-indigo-600 hover:bg-indigo-700"
            onClick={() => void saveThen(`/admin/tests/${testId}/questions`)}
            disabled={saving}
          >
            {saving ? "Saving…" : "Next: Add Questions"}
            {!saving && <ArrowRight className="ml-2 h-4 w-4" />}
          </Button>
        </div>
      ) : step === "settings" ? (
        <div className="flex justify-between gap-2 pb-8">
          <Button
            variant="outline"
            onClick={() => navigate(`/admin/tests/${testId}/questions`)}
            disabled={saving}
          >
            <ArrowLeft className="mr-2 h-4 w-4" /> Back
          </Button>
          <Button
            className="bg-indigo-600 hover:bg-indigo-700"
            onClick={() => void saveThen(`/admin/tests/${testId}/publish`)}
            disabled={saving}
          >
            {saving ? "Saving…" : "Next: Review"}
            {!saving && <ArrowRight className="ml-2 h-4 w-4" />}
          </Button>
        </div>
      ) : (
        <div className="flex justify-end gap-2 pb-8">
          <Button
            variant="outline"
            onClick={() => navigate(`/admin/tests/${testId}/questions`)}
          >
            Next: Questions
          </Button>
          <Button
            className="bg-indigo-600 hover:bg-indigo-700"
            onClick={() => void save()}
            disabled={saving}
          >
            {saving ? "Saving…" : "Save Settings"}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Minutes between two datetime-local values, or null when either is missing/invalid. */
function minutesBetween(startLocal: string, endLocal: string): number | null {
  if (!startLocal || !endLocal) return null;
  const ms = new Date(endLocal).getTime() - new Date(startLocal).getTime();
  return Number.isFinite(ms) && ms > 0 ? Math.round(ms / 60000) : null;
}

function formatClock(local: string): string {
  const d = new Date(local);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

// ── Small helper components ────────────────────────────────────────────────────

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        {description && (
          <p className="text-xs text-slate-500 mt-0.5">{description}</p>
        )}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label>
        {label}
        {required && <span className="text-rose-500 ml-0.5">*</span>}
      </Label>
      {children}
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 cursor-pointer">
      <Checkbox
        checked={checked}
        onCheckedChange={(v) => onChange(Boolean(v))}
        className="mt-0.5"
      />
      <div>
        <p className="text-sm font-medium text-slate-800">{label}</p>
        {description && <p className="text-xs text-slate-500">{description}</p>}
      </div>
    </label>
  );
}

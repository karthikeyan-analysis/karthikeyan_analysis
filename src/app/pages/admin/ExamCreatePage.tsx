import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useData } from "../../context/DataContext";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select";
import { RadioGroup, RadioGroupItem } from "../../components/ui/radio-group";
import ExamBatchAssignmentFields, {
  inferExamBatchMode,
  type ExamBatchMode,
} from "../../components/exams/ExamBatchAssignmentFields";
import ExamWizardStepper from "../../components/exams/ExamWizardStepper";
import { normalizeExamBatchFields } from "../../features/exams/examBatchUtils";
import { createExamTest } from "../../features/exams/examApi";
import { DEFAULT_MARKS_PER_QUESTION } from "../../features/exams/examMarks";
import { DEFAULT_EXAM_SETTINGS } from "../../features/exams/settings";
import { EXAM_TEST_TYPES } from "../../features/exams/types";
import { ArrowRight } from "lucide-react";

type AudienceMode = "selected_batches" | "all_batches";
type SubjectMode = "common" | "per_batch";

/**
 * Step 1 of 4 — Basics. Name, type, subject and batches only. Question
 * structure comes in step 2; passcode, schedule and monitoring in step 3.
 */
export default function ExamCreatePage() {
  const navigate = useNavigate();
  const { batches } = useData();
  const [creating, setCreating] = useState(false);
  const [testName, setTestName] = useState("");
  const [testType, setTestType] = useState<string>(EXAM_TEST_TYPES[0]);
  const [audienceMode, setAudienceMode] = useState<AudienceMode>("selected_batches");
  const [batchMode, setBatchMode] = useState<ExamBatchMode>("single");
  const [batchIds, setBatchIds] = useState<string[]>(() =>
    batches[0]?.id ? [batches[0].id] : [],
  );
  const [subjectMode, setSubjectMode] = useState<SubjectMode>("common");
  const [subject, setSubject] = useState("");
  const [subjectByBatchId, setSubjectByBatchId] = useState<Record<string, string>>({});

  const effectiveBatchIds = useMemo(() => {
    if (audienceMode === "all_batches") return batches.map((b) => b.id);
    return batchIds;
  }, [audienceMode, batchIds, batches]);

  const selectedBatches = useMemo(
    () =>
      effectiveBatchIds.flatMap((id) => {
        const batch = batches.find((b) => b.id === id);
        return batch ? [batch] : [];
      }),
    [effectiveBatchIds, batches],
  );

  const subjects = useMemo(() => {
    const names = new Set<string>();
    for (const id of effectiveBatchIds) {
      const batch = batches.find((b) => b.id === id);
      for (const s of batch?.subjects || []) {
        const t = s.trim();
        if (t) names.add(t);
      }
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [effectiveBatchIds, batches]);

  const create = async () => {
    if (!testName.trim()) {
      alert("Please enter the test name.");
      return;
    }
    let normalized: { batchId: string; batchIds: string[] };
    try {
      normalized = normalizeExamBatchFields(effectiveBatchIds);
    } catch {
      alert("Please select at least one batch.");
      return;
    }
    const cleanSubjectByBatch = Object.fromEntries(
      normalized.batchIds.map((id) => [id, (subjectByBatchId[id] || "").trim()]),
    );
    if (subjectMode === "common" && !subject.trim()) {
      alert("Please select or enter a subject.");
      return;
    }
    if (subjectMode === "per_batch" && Object.values(cleanSubjectByBatch).some((s) => !s)) {
      alert("Please select a subject for every selected batch.");
      return;
    }
    setCreating(true);
    try {
      const now = Date.now();
      // Placeholder window (closes in 24 h); the admin sets the real schedule in step 3.
      const start = new Date(now).toISOString();
      const end = new Date(now + 24 * 60 * 60 * 1000).toISOString();
      const resolvedSubject =
        subjectMode === "common"
          ? subject.trim()
          : [...new Set(Object.values(cleanSubjectByBatch))].join(", ");
      const id = await createExamTest({
        title: testName.trim(),
        testType,
        batchId: normalized.batchId,
        batchIds: normalized.batchIds,
        subject: resolvedSubject,
        subjectMode,
        subjectByBatchId: subjectMode === "per_batch" ? cleanSubjectByBatch : {},
        partsMode: "single",
        instructions: "",
        startAt: start,
        endAt: end,
        durationMinutes: 60,
        totalQuestions: 0,
        totalMarks: 0,
        defaultMarksPerQuestion: DEFAULT_MARKS_PER_QUESTION,
        negativeMarkPerWrong: 0,
        showAnswersAfter: "after_end",
        visibility: "BATCH",
        selectedStudentRecordIds: [],
        status: "draft",
        settings: { ...DEFAULT_EXAM_SETTINGS, accessMode: "both" },
      });
      navigate(`/admin/tests/${id}/questions`);
    } catch (e) {
      console.error(e);
      alert("Could not create test.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <ExamWizardStepper current={1} />

      <Card className="border-slate-200">
        <CardHeader>
          <CardTitle>Step 1 – Basic Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>
              Test Name <span className="text-red-500">*</span>
            </Label>
            <Input
              value={testName}
              onChange={(e) => setTestName(e.target.value)}
              placeholder="e.g. Unit Test 03 – Statistics"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label>
                Test Type <span className="text-red-500">*</span>
              </Label>
              <Select value={testType} onValueChange={setTestType}>
                <SelectTrigger>
                  <SelectValue placeholder="Select test type" />
                </SelectTrigger>
                <SelectContent>
                  {EXAM_TEST_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {subjectMode === "common" ? (
              <div className="space-y-2">
                <Label>
                  Subject <span className="text-red-500">*</span>
                </Label>
                {subjects.length > 0 ? (
                  <Select value={subject} onValueChange={setSubject}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select subject" />
                    </SelectTrigger>
                    <SelectContent>
                      {subjects.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Statistics"
                  />
                )}
              </div>
            ) : null}
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div>
              <Label>
                Batches <span className="text-red-500">*</span>
              </Label>
              <p className="mt-1 text-xs text-slate-500">
                Choose every batch that should take this test, or make it common for all batches.
              </p>
            </div>
            <RadioGroup
              value={audienceMode}
              onValueChange={(v) => {
                const next = v as AudienceMode;
                setAudienceMode(next);
                if (next === "all_batches") {
                  const ids = batches.map((b) => b.id);
                  setBatchIds(ids);
                  setBatchMode(inferExamBatchMode(ids));
                }
              }}
              className="grid gap-2 md:grid-cols-2"
            >
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm">
                <RadioGroupItem value="selected_batches" className="mt-0.5" />
                <span>
                  <span className="block font-semibold text-slate-900">Selected batches</span>
                  <span className="text-xs text-slate-500">Pick one or more batches.</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm">
                <RadioGroupItem value="all_batches" className="mt-0.5" />
                <span>
                  <span className="block font-semibold text-slate-900">All batches</span>
                  <span className="text-xs text-slate-500">Includes every current batch.</span>
                </span>
              </label>
            </RadioGroup>

            {audienceMode === "selected_batches" ? (
              <ExamBatchAssignmentFields
                batches={batches.map((b) => ({ id: b.id, name: b.name }))}
                mode={batchMode}
                batchIds={batchIds}
                onModeChange={setBatchMode}
                onBatchIdsChange={(ids) => {
                  setBatchIds(ids);
                  setBatchMode(inferExamBatchMode(ids));
                }}
                hint="You can adjust batches any time in the Basics step."
              />
            ) : (
              <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-3 text-sm text-indigo-900">
                All {batches.length} batch{batches.length === 1 ? "" : "es"} will be included.
              </div>
            )}
            <div className="text-right text-xs font-semibold text-indigo-700">
              Selected: {selectedBatches.length} Batch{selectedBatches.length === 1 ? "" : "es"}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 p-4">
            <div>
              <Label>Subject assignment</Label>
              <p className="mt-1 text-xs text-slate-500">
                Use one subject for the whole test, or a different subject label for each batch.
              </p>
            </div>
            <RadioGroup
              value={subjectMode}
              onValueChange={(v) => setSubjectMode(v as SubjectMode)}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <RadioGroupItem value="common" />
                Common subject
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <RadioGroupItem value="per_batch" />
                Subject per batch
              </label>
            </RadioGroup>
            {subjectMode === "per_batch" ? (
              <div className="space-y-3">
                {selectedBatches.map((batch) => {
                  const batchSubjects = batch.subjects || [];
                  return (
                    <div
                      key={batch.id}
                      className="grid gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-[220px_1fr] md:items-center"
                    >
                      <div className="text-sm font-medium text-slate-800">{batch.name}</div>
                      {batchSubjects.length > 0 ? (
                        <Select
                          value={subjectByBatchId[batch.id] || ""}
                          onValueChange={(v) =>
                            setSubjectByBatchId((prev) => ({ ...prev, [batch.id]: v }))
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select subject for this batch" />
                          </SelectTrigger>
                          <SelectContent>
                            {batchSubjects.map((s) => (
                              <SelectItem key={s} value={s}>
                                {s}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          value={subjectByBatchId[batch.id] || ""}
                          onChange={(e) =>
                            setSubjectByBatchId((prev) => ({ ...prev, [batch.id]: e.target.value }))
                          }
                          placeholder="Enter subject"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="flex justify-between gap-2 pt-2">
            <Button variant="outline" onClick={() => navigate("/admin/tests")} disabled={creating}>
              Cancel
            </Button>
            <Button
              className="bg-indigo-600 hover:bg-indigo-700"
              onClick={() => void create()}
              disabled={creating}
            >
              {creating ? "Creating…" : "Next: Add Questions"}
              {!creating && <ArrowRight className="ml-2 h-4 w-4" />}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

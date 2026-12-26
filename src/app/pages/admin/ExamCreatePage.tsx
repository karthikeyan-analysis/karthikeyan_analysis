import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useData } from "../../context/DataContext";
import BatchCheckList from "../../components/exams/BatchCheckList";
import { WizardFooter, WizardLabel, WizardPage, WizardSection } from "../../components/exams/WizardUi";
import { KaButton, kaInput } from "../../components/ka/ui";
import { subjectOptions } from "../../features/classContent/subjects";
import { normalizeExamBatchFields } from "../../features/exams/examBatchUtils";
import { createExamTest } from "../../features/exams/examApi";
import { DEFAULT_MARKS_PER_QUESTION } from "../../features/exams/examMarks";
import { DEFAULT_EXAM_SETTINGS } from "../../features/exams/settings";
import { EXAM_TEST_TYPES } from "../../features/exams/types";
import { ArrowRight } from "lucide-react";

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
  const [batchIds, setBatchIds] = useState<string[]>([]);
  const [subjectMode, setSubjectMode] = useState<SubjectMode>("common");
  const [subject, setSubject] = useState("");
  const [subjectByBatchId, setSubjectByBatchId] = useState<Record<string, string>>({});

  const selectedBatches = useMemo(
    () => batches.filter((b) => batchIds.includes(b.id)),
    [batchIds, batches],
  );
  const subjects = useMemo(() => subjectOptions(batches, batchIds), [batchIds, batches]);

  const create = async () => {
    if (!testName.trim()) {
      alert("Please enter the test name.");
      return;
    }
    let normalized: { batchId: string; batchIds: string[] };
    try {
      normalized = normalizeExamBatchFields(batchIds);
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
        scheduleSet: false,
        durationMinutes: 60,
        totalQuestions: 0,
        totalMarks: 0,
        defaultMarksPerQuestion: DEFAULT_MARKS_PER_QUESTION,
        negativeMarkPerWrong: 0,
        showAnswersAfter: "after_end",
        visibility: "BATCH",
        selectedStudentRecordIds: [],
        status: "draft",
        // The mock-up starts with every "Monitoring & Access" box ticked.
        settings: {
          ...DEFAULT_EXAM_SETTINGS,
          accessMode: "both",
          mobileMonitoring: "required",
          laptopOnly: true,
          responseSheetExplanation: true,
        },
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
    <WizardPage current={1}>
      <WizardSection title="Basic Details">
        <label className="block">
          <WizardLabel required>Test Name</WizardLabel>
          <input
            className={kaInput}
            value={testName}
            onChange={(e) => setTestName(e.target.value)}
            placeholder="e.g. Unit Test 03 – Statistics"
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <WizardLabel required>Test Type</WizardLabel>
            <select className={kaInput} value={testType} onChange={(e) => setTestType(e.target.value)}>
              {EXAM_TEST_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <WizardLabel required>Subject</WizardLabel>
            {subjectMode === "common" ? (
              <select className={kaInput} value={subject} onChange={(e) => setSubject(e.target.value)}>
                <option value="">Select subject</option>
                {[...new Set([...subjects, ...(subject ? [subject] : [])])].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            ) : (
              <span className="flex h-9 items-center text-xs text-slate-500">Set per batch below</span>
            )}
          </label>
        </div>

        <div>
          <WizardLabel required>Batches</WizardLabel>
          <BatchCheckList batches={batches} selected={batchIds} onChange={setBatchIds} />
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            className="accent-ka-purple"
            checked={subjectMode === "per_batch"}
            onChange={(e) => setSubjectMode(e.target.checked ? "per_batch" : "common")}
          />
          Use a different subject for each batch
        </label>
        {subjectMode === "per_batch" &&
          selectedBatches.map((batch) => (
            <label key={batch.id} className="grid items-center gap-2 sm:grid-cols-[200px_1fr]">
              <span className="text-sm font-semibold text-ka-ink">{batch.name}</span>
              <select
                className={kaInput}
                value={subjectByBatchId[batch.id] || ""}
                onChange={(e) => setSubjectByBatchId((prev) => ({ ...prev, [batch.id]: e.target.value }))}
              >
                <option value="">Select subject for this batch</option>
                {subjectOptions(batches, [batch.id]).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          ))}
      </WizardSection>

      <WizardFooter
        left={
          <KaButton variant="outline" size="lg" onClick={() => navigate("/admin/tests")} disabled={creating}>
            Cancel
          </KaButton>
        }
        right={
          <KaButton size="lg" onClick={() => void create()} disabled={creating}>
            {creating ? "Creating…" : "Next: Add Questions"}
            {!creating && <ArrowRight className="h-4 w-4" />}
          </KaButton>
        }
      />
    </WizardPage>
  );
}

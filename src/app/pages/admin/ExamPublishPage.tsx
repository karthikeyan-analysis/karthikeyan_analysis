import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert";
import { Button } from "../../components/ui/button";
import { WizardFooter, WizardPage, WizardSection } from "../../components/exams/WizardUi";
import { KaButton } from "../../components/ka/ui";
import { useData } from "../../context/DataContext";
import {
  getExamTest,
  listPrivateQuestions,
  listPublicQuestions,
  updateExamTest,
} from "../../features/exams/examApi";
import {
  openAdminPreviewPdf,
  openAdminPreviewWindow,
} from "../../features/exams/adminPreviewPdf";
import { formatExamBatchLabel } from "../../features/exams/examBatchUtils";
import { getEffectiveExamSettings } from "../../features/exams/settings";
import { reviewReadiness, scheduleLabel, monitoringLabel } from "../../features/exams/reviewUtils";
import type { ExamQuestionPublic, ExamTest } from "../../features/exams/types";
import { ArrowLeft, CheckCircle2, Download, Send, TriangleAlert } from "lucide-react";

/** Step 4 of 4 — Review & Publish. */
export default function ExamPublishPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { batches } = useData();
  const testId = id || "";
  const [test, setTest] = useState<ExamTest | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionPublic[]>([]);
  const [keyedCount, setKeyedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [downloadingPreview, setDownloadingPreview] = useState(false);

  const loadPublishPanel = async () => {
    if (!testId) return;
    setLoading(true);
    setLoadError("");
    try {
      const t = await getExamTest(testId);
      setTest(t);
      if (t) {
        const [qs, keys] = await Promise.all([
          listPublicQuestions(testId).catch(() => [] as ExamQuestionPublic[]),
          listPrivateQuestions(testId).catch(() => []),
        ]);
        setQuestions(qs);
        setKeyedCount(keys.filter((k) => typeof k.correctIndex === "number").length);
      }
    } catch (e: any) {
      console.error(e);
      setLoadError(e?.message || "Failed to load publish details.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!testId) return;
    void loadPublishPanel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testId]);

  const readiness = useMemo(
    () => (test ? reviewReadiness({ test, questions, keyedCount }) : null),
    [test, questions, keyedCount],
  );

  const publish = async () => {
    if (!test || !readiness?.ready) return;
    setPublishing(true);
    try {
      const publishedAt = new Date().toISOString();
      await updateExamTest(testId, { status: "published", publishedAt });
      setTest({ ...test, status: "published", publishedAt });
      alert("Test published successfully.");
      navigate(`/admin/tests/${testId}/dashboard`);
    } catch (e) {
      console.error(e);
      alert("Failed to publish test.");
    } finally {
      setPublishing(false);
    }
  };

  const downloadPreview = async (withExplanations = false) => {
    if (!test) return;
    // Open the tab before awaiting Firestore, while still inside the click gesture.
    const previewWin = openAdminPreviewWindow();
    setDownloadingPreview(true);
    try {
      const [qs, keys] = await Promise.all([
        listPublicQuestions(testId),
        listPrivateQuestions(testId),
      ]);
      openAdminPreviewPdf({ test, questions: qs, keys, withExplanations }, previewWin);
    } catch (e) {
      console.error(e);
      previewWin?.close();
      alert("Failed to prepare preview PDF. Please save questions and try again.");
    } finally {
      setDownloadingPreview(false);
    }
  };

  if (loading) return <div className="text-sm text-slate-500">Loading review…</div>;
  if (loadError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Could not load the review</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3 mt-1">
          <span>{loadError}</span>
          <Button size="sm" variant="outline" onClick={() => void loadPublishPanel()}>
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  if (!test || !readiness) return <div className="text-sm text-slate-500">Test not found.</div>;

  const settings = getEffectiveExamSettings(test);
  const published = test.status === "published";
  const rows: [string, string][] = [
    ["Test Name", test.title],
    ["Test Type", test.testType || "—"],
    ["Subject", test.subject || "—"],
    ["Batches", formatExamBatchLabel(test, batches)],
    ["Total Questions", String(questions.length || test.totalQuestions || 0)],
    ["Total Marks", String(test.totalMarks ?? 0)],
    ["Duration", `${test.durationMinutes} Minutes`],
    ["Schedule", test.scheduleSet === false ? "Not chosen yet" : scheduleLabel(test.startAt, test.endAt)],
    ["Monitoring", monitoringLabel(settings.mobileMonitoring)],
  ];

  const downloads = [
    {
      label: "Download Discussion Copy",
      hint: "Answer key with each question's explanation, for class discussion",
      explanations: true,
      className: "border-[#2563EB]/70 bg-[#EEF4FF] text-[#1D4ED8] hover:bg-[#E2ECFF]",
    },
    {
      label: "Download Preview Copy",
      hint: "The question paper as students will see it",
      explanations: false,
      className: "border-ka-purple/70 bg-[#F6F2FF] text-ka-purple hover:bg-ka-lav",
    },
  ];

  return (
    <WizardPage current={4} testId={testId} published={published}>
      <WizardSection title="Review & Publish">
        <div className="grid items-center gap-4 sm:grid-cols-[1fr_220px]">
          <dl className="space-y-0.5 text-[13px]">
            {rows.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[130px_12px_1fr] gap-1">
                <dt className="font-bold text-ka-ink">{label}</dt>
                <span aria-hidden className="font-bold text-ka-ink">:</span>
                <dd className="font-medium text-slate-800">{value}</dd>
              </div>
            ))}
          </dl>

          <div
            className={`flex flex-col items-center gap-2 rounded-xl p-5 text-center ${readiness.ready ? "bg-green-50" : "bg-amber-50"}`}
          >
            {readiness.ready ? (
              <CheckCircle2 className="h-16 w-16 fill-green-600 text-white" />
            ) : (
              <TriangleAlert className="h-14 w-14 text-amber-600" />
            )}
            <div className="text-lg font-extrabold text-ka-ink">
              {published ? "Published" : readiness.ready ? "Ready to Publish" : "Not ready yet"}
            </div>
            <div className={`text-xs font-medium ${readiness.ready ? "text-green-700" : "text-amber-700"}`}>
              {readiness.ready ? "All details are configured." : "Fix the items below to publish."}
            </div>
          </div>
        </div>

        {readiness.blockers.length > 0 && (
          <Alert variant="destructive">
            <AlertTitle>Must fix before publishing</AlertTitle>
            <AlertDescription>
              <ul className="list-disc space-y-1 pl-5">
                {readiness.blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}
        {readiness.warnings.length > 0 && (
          <Alert>
            <AlertTitle>Please review</AlertTitle>
            <AlertDescription>
              <ul className="list-disc space-y-1 pl-5">
                {readiness.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {downloads.map((d) => (
            <button
              key={d.label}
              type="button"
              title={d.hint}
              onClick={() => void downloadPreview(d.explanations)}
              disabled={downloadingPreview || questions.length === 0}
              className={`flex h-12 items-center justify-center gap-2 rounded-lg border text-sm font-bold disabled:opacity-50 ${d.className}`}
            >
              <Download className="h-5 w-5" />
              {downloadingPreview ? "Preparing…" : d.label}
            </button>
          ))}
        </div>
      </WizardSection>

      <WizardFooter
        left={
          <KaButton
            variant="outline"
            size="lg"
            onClick={() => navigate(`/admin/tests/${testId}/settings?step=settings`)}
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </KaButton>
        }
        right={
          <>
            {!published && (
              <KaButton variant="outline" size="lg" className="bg-[#F6F2FF]" onClick={() => navigate("/admin/tests")}>
                Save as Draft
              </KaButton>
            )}
            <KaButton size="lg" onClick={() => void publish()} disabled={publishing || published || !readiness.ready}>
              <Send className="h-4 w-4" />
              {publishing ? "Publishing…" : published ? "Already published" : "Publish Test"}
            </KaButton>
          </>
        }
      />
    </WizardPage>
  );
}

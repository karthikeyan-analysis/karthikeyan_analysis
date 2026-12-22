import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import ExamWizardStepper from "../../components/exams/ExamWizardStepper";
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
    ["Schedule", scheduleLabel(test.startAt, test.endAt)],
    ["Monitoring", monitoringLabel(settings.mobileMonitoring)],
    ["Device", settings.laptopOnly ? "Laptop / desktop only" : "Any device"],
    ["Passcode", test.accessPasswordHash ? "Set" : "Not set"],
  ];

  return (
    <div className="space-y-5">
      <ExamWizardStepper current={4} testId={testId} />

      <Card>
        <CardHeader>
          <CardTitle>Step 4 – Review & Publish</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-[1fr_260px]">
            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="grid grid-cols-[150px_1fr] gap-3 px-4 py-2">
                  <dt className="font-semibold text-slate-600">{label}</dt>
                  <dd className="text-slate-900">: {value}</dd>
                </div>
              ))}
            </dl>

            <div
              className={
                readiness.ready
                  ? "flex flex-col items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center"
                  : "flex flex-col items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-5 text-center"
              }
            >
              {readiness.ready ? (
                <CheckCircle2 className="h-12 w-12 text-emerald-600" />
              ) : (
                <TriangleAlert className="h-12 w-12 text-amber-600" />
              )}
              <div className="text-lg font-bold text-slate-900">
                {published ? "Published" : readiness.ready ? "Ready to Publish" : "Not ready yet"}
              </div>
              <div className="text-xs text-slate-600">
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

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="border-indigo-200 text-indigo-700"
              onClick={() => void downloadPreview(false)}
              disabled={downloadingPreview || questions.length === 0}
            >
              <Download className="mr-2 h-4 w-4" />
              {downloadingPreview ? "Preparing…" : "Download Preview Copy"}
            </Button>
            <Button
              variant="outline"
              className="border-sky-200 text-sky-700"
              title="Answer key with each question's explanation, for class discussion"
              onClick={() => void downloadPreview(true)}
              disabled={downloadingPreview || questions.length === 0}
            >
              <Download className="mr-2 h-4 w-4" />
              Download Discussion Copy
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
            <Button variant="outline" onClick={() => navigate(`/admin/tests/${testId}/settings?step=settings`)}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Back
            </Button>
            <div className="flex gap-2">
              {!published && (
                <Button variant="outline" onClick={() => navigate("/admin/tests")}>
                  Save as Draft
                </Button>
              )}
              <Button
                className="bg-indigo-600 hover:bg-indigo-700"
                onClick={() => void publish()}
                disabled={publishing || published || !readiness.ready}
              >
                <Send className="mr-2 h-4 w-4" />
                {publishing ? "Publishing…" : published ? "Already published" : "Publish Test"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

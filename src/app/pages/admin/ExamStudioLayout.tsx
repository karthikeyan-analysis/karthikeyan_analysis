import { useCallback, useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate, useParams } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { getExamTest, listAttemptsForAdmin, listPublicQuestions } from "../../features/exams/examApi";
import type { ExamTest } from "../../features/exams/types";
import { ArrowLeft, RefreshCw } from "lucide-react";

export default function ExamStudioLayout() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const testId = id || "";
  const [test, setTest] = useState<ExamTest | null>(null);
  const [questionCount, setQuestionCount] = useState(0);
  const [attemptCount, setAttemptCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const loadedTestIdRef = useRef<string>("");

  const loadWorkspace = useCallback(async (showSpinner: boolean) => {
    if (!testId) return;
    if (showSpinner) setLoading(true);
    setLoadError("");
    try {
      const t = await getExamTest(testId);
      setTest(t);
      loadedTestIdRef.current = t ? testId : "";
      if (!t) return;

      const [qsRes, attRes] = await Promise.allSettled([
        listPublicQuestions(testId),
        listAttemptsForAdmin(testId),
      ]);
      if (qsRes.status === "fulfilled") {
        setQuestionCount(qsRes.value.length);
      } else {
        setQuestionCount(t.totalQuestions || 0);
      }
      if (attRes.status === "fulfilled") {
        setAttemptCount(attRes.value.length);
      }
    } catch (e: any) {
      console.error(e);
      if (showSpinner || loadedTestIdRef.current !== testId) {
        setLoadError(e?.message || "Failed to load this test workspace. Please try again.");
      }
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [testId]);

  useEffect(() => {
    if (!testId) return;
    const isInitialForTest = loadedTestIdRef.current !== testId;
    void loadWorkspace(isInitialForTest);
  }, [testId, location.pathname, loadWorkspace]);

  const isResultsPage =
    location.pathname.includes(`/admin/tests/${testId}/results`) ||
    location.pathname.includes(`/admin/tests/${testId}/response-sheets`);

  if (loading) return <div className="text-sm text-slate-500">Loading test workspace...</div>;

  if (loadError && !test) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" className="-ml-3" onClick={() => navigate("/admin/tests")}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          Tests
        </Button>
        <Alert variant="destructive">
          <AlertTitle>Could not load test</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3 mt-1">
            <span>{loadError}</span>
            <Button size="sm" variant="outline" onClick={() => void loadWorkspace(true)}>
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!test) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Test not found</AlertTitle>
        <AlertDescription>This test does not exist.</AlertDescription>
      </Alert>
    );
  }

  // The "Create New Test" steps draw their own heading and progress bar.
  const isWizardStep =
    /\/(questions|publish)$/.test(location.pathname) || new URLSearchParams(location.search).has("step");
  if (isWizardStep) return <Outlet />;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Button variant="ghost" className="-ml-3" onClick={() => navigate("/admin/tests")}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Tests
          </Button>
          <div className="flex items-center gap-2 flex-wrap mt-1 mb-1">
            <h1 className="text-xl font-semibold text-slate-900 truncate">{test.title}</h1>
            <Badge variant="outline">{test.subject}</Badge>
            <Badge className={test.status === "published" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-800"}>
              {test.status === "published" ? "Published" : "Draft"}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">Questions: {questionCount} • Attempts: {attemptCount}</p>
        </div>
        {isResultsPage ? null : questionCount === 0 ? (
          <Button
            className="bg-indigo-600 hover:bg-indigo-700"
            onClick={() => navigate(`/admin/tests/${testId}/questions`)}
          >
            Add Questions
          </Button>
        ) : (
          <Button
            className="bg-indigo-600 hover:bg-indigo-700"
            onClick={() => navigate(`/admin/tests/${testId}/publish`)}
          >
            Continue to Publish
          </Button>
        )}
      </div>

      <Outlet />
    </div>
  );
}


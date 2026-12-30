import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import { Download, Loader2 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { Button } from "../../components/ui/button";
import { cn } from "../../components/ui/utils";
import {
  CBT_FONT,
  CandidatePhoto,
  CbtFooter,
  CbtLogoBar,
} from "../../components/exams/CbtParts";
import {
  getAttempt,
  getExamTest,
  listPublicQuestions,
} from "../../features/exams/examApi";
import type {
  ExamAttempt,
  ExamQuestionPublic,
  ExamTest,
} from "../../features/exams/types";
import {
  buildCbtSummary,
  cbtSummaryStorageKey,
  type CbtSummaryRow,
} from "../../features/exams/cbtSummary";
import {
  feedbackId,
  getFeedbackSettings,
  hasFeedback,
  submitFeedback,
} from "../../features/feedback/testFeedback";
import { useStudentPhoto } from "../../features/students/useStudentPhoto";

type Step = "loading" | "feedback" | "summary" | "exit";

const MIN_FEEDBACK_WORDS = 20;

function countWords(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * What the candidate sees after the test is submitted:
 * feedback form → assessment summary (+ response sheet) → exit screen.
 */
export default function ExamCompletion() {
  const { id } = useParams();
  const testId = id || "";
  const { user } = useAuth();
  const navigate = useNavigate();
  const { photoURL } = useStudentPhoto();

  const [step, setStep] = useState<Step>("loading");
  const [test, setTest] = useState<ExamTest | null>(null);
  const [attempt, setAttempt] = useState<ExamAttempt | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionPublic[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [feedbackError, setFeedbackError] = useState("");
  const [feedbackFailed, setFeedbackFailed] = useState(false);
  const [sureHint, setSureHint] = useState(false);

  const uid = user?.id || "";

  useEffect(() => {
    if (!testId || !uid) return;
    let cancelled = false;
    (async () => {
      try {
        const [t, a, qs] = await Promise.all([
          getExamTest(testId),
          getAttempt(testId, uid),
          listPublicQuestions(testId),
        ]);
        if (cancelled) return;
        if (!t || !a) {
          setLoadError("We could not find your submitted test.");
          return;
        }
        if (a.status !== "submitted") {
          // Not finished yet: send them back to the exam room.
          navigate(`/student/tests/${testId}`, { replace: true });
          return;
        }
        setTest(t);
        setAttempt(a);
        setQuestions(qs);

        let askFeedback = false;
        try {
          const settings = await getFeedbackSettings();
          askFeedback =
            settings.enabled &&
            (a.submittedAt || "") >= settings.enabledAt &&
            !(await hasFeedback(feedbackId(testId, uid, a.startedAt)));
        } catch (e) {
          console.warn("Feedback check failed", e);
        }
        if (!cancelled) setStep(askFeedback ? "feedback" : "summary");
      } catch (e) {
        console.error(e);
        if (!cancelled) setLoadError("Could not load your assessment summary.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate, testId, uid]);

  const rows: CbtSummaryRow[] = useMemo(() => {
    if (!test || !attempt) return [];
    try {
      const raw = sessionStorage.getItem(cbtSummaryStorageKey(testId, uid));
      if (raw) {
        const parsed = JSON.parse(raw) as CbtSummaryRow[];
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch {}
    // Page was reloaded: rebuild from the saved attempt (visited state is not
    // stored, so every unanswered question counts as "Not Answered").
    const visitedAll: Record<string, true> = {};
    questions.forEach((q) => (visitedAll[q.id] = true));
    return buildCbtSummary(
      test,
      questions,
      attempt.answers || {},
      attempt.markedForReview || [],
      visitedAll,
    );
  }, [attempt, questions, test, testId, uid]);

  if (!user) return null;

  const candidateName =
    attempt?.participantName?.trim() || user.name?.trim() || "Student";
  const words = countWords(comment);
  const feedbackReady = words >= MIN_FEEDBACK_WORDS;

  const sendFeedback = async () => {
    if (!test || !attempt) return;
    if (!feedbackReady) {
      setFeedbackError(`Please write at least ${MIN_FEEDBACK_WORDS} words.`);
      return;
    }
    setSending(true);
    setFeedbackError("");
    try {
      await submitFeedback({
        id: feedbackId(testId, uid, attempt.startedAt),
        testId,
        testTitle: test.title,
        studentUid: uid,
        studentName: candidateName,
        studentId: user.studentId || user.studentRecordId || "",
        email: attempt.participantEmail || user.email || "",
        isGuest: Boolean(user.isGuestExamParticipant),
        rating: 0,
        difficulty: "",
        comment: comment.trim().slice(0, 1000),
        submittedAt: new Date().toISOString(),
      });
      setStep("summary");
    } catch (e) {
      console.error(e);
      setFeedbackFailed(true);
      setFeedbackError(
        "Could not send your feedback. Check your internet and try again.",
      );
    } finally {
      setSending(false);
    }
  };

  const photo = (
    <>
      <CandidatePhoto photoURL={photoURL} name={candidateName} className="h-20 w-20" />
      <div className="break-words text-sm font-bold text-sky-800 sm:text-center">{candidateName}</div>
    </>
  );

  const shell = (children: ReactNode) => (
    <div className={cn("min-h-screen flex flex-col bg-white", CBT_FONT)}>
      {step === "summary" ? (
        <>
          <div className="shrink-0 bg-[#0c1b3d] px-3 py-1.5 text-xs font-bold text-yellow-300">
            {test?.title || "Assessment"}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-b border-sky-200 bg-white px-4 py-2 sm:px-6">
            <CbtLogoBar className="min-w-0 flex-1 basis-60 border-b-0" />
            <div className="flex items-center gap-4">{photo}</div>
          </div>
        </>
      ) : (
        <>
          {step === "exit" ? null : <CbtLogoBar />}
          <div className="h-9 shrink-0 bg-[#0018f9]" />
        </>
      )}
      <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
        <div className="flex-1 min-w-0 p-4 sm:p-6">{children}</div>
        {step === "feedback" || step === "loading" ? (
          <aside className="shrink-0 sm:w-[200px] flex sm:flex-col items-center gap-2 p-4 border-t sm:border-t-0 sm:border-l border-slate-200">
            {photo}
          </aside>
        ) : null}
      </div>
      <CbtFooter />
    </div>
  );

  if (loadError) {
    return shell(
      <div className="mx-auto max-w-md space-y-3 pt-10 text-center">
        <p className="text-sm text-slate-700">{loadError}</p>
        <Button variant="outline" onClick={() => navigate("/student/tests")}>
          Back to tests
        </Button>
      </div>,
    );
  }

  if (step === "loading") {
    return shell(
      <div className="flex items-center justify-center gap-2 pt-20 text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>,
    );
  }

  // ── Candidate Feedback Form ──
  if (step === "feedback") {
    return shell(
      <div className="max-w-3xl">
        <div className="bg-sky-100 px-4 py-2 text-base font-bold text-slate-700">
          Candidate Feedback Form
        </div>
        <div className="space-y-4 px-4 pt-6">
          <div className="flex gap-4 text-slate-900">
            <span className="font-semibold">1</span>
            <label htmlFor="cbt-feedback" className="font-bold">
              Feedback about this Test{" "}
              <span className="font-normal italic">
                (Minimum {MIN_FEEDBACK_WORDS} words)
              </span>
            </label>
          </div>
          <textarea
            id="cbt-feedback"
            value={comment}
            maxLength={1000}
            rows={7}
            onChange={(e) => {
              setComment(e.target.value);
              setFeedbackError("");
            }}
            className="w-full resize-y rounded border border-slate-400 bg-white p-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
          />
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className={cn(feedbackReady && "text-emerald-700")}>
              {words} / {MIN_FEEDBACK_WORDS} words
            </span>
            {feedbackError ? (
              <span className="text-rose-600">{feedbackError}</span>
            ) : null}
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button
              className="bg-sky-600 px-10 hover:bg-sky-700 text-white"
              disabled={sending || !feedbackReady}
              onClick={() => void sendFeedback()}
            >
              {sending ? "Submitting..." : "Submit"}
            </Button>
            {feedbackFailed ? (
              <Button variant="outline" onClick={() => setStep("summary")}>
                Skip feedback
              </Button>
            ) : null}
          </div>
        </div>
      </div>,
    );
  }

  // ── Assessment Summary ──
  if (step === "summary") {
    const headers = [
      "Section Name",
      "No. of Questions",
      "Answered",
      "Not Answered",
      "Marked for Review",
      "Answered & Marked for Review (will be considered for evaluation)",
      "Not Visited",
    ];
    return shell(
      <div className="mx-auto max-w-4xl">
        <h2 className="mb-4 text-center text-lg font-bold text-slate-900">
          Assessment Summary
        </h2>
        <div className="overflow-x-auto rounded-lg border border-sky-900/60">
          <table className="w-full min-w-[640px] border-collapse text-center text-sm">
            <thead>
              <tr className="bg-sky-100 text-slate-900">
                {headers.map((h, i) => (
                  <th
                    key={h}
                    className={cn(
                      "border border-sky-900/40 px-2 py-2 text-xs font-bold",
                      i === 5 && "text-[11px]",
                    )}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name} className="text-slate-900">
                  <td className="border border-sky-900/40 px-2 py-2 font-bold">
                    {r.name}
                  </td>
                  <td className="border border-sky-900/40 px-2 py-2 font-bold">
                    {r.total}
                  </td>
                  <td className="border border-sky-900/40 px-2 py-2 font-bold">
                    {r.answered}
                  </td>
                  <td className="border border-sky-900/40 px-2 py-2 font-bold">
                    {r.notAnswered}
                  </td>
                  <td className="border border-sky-900/40 px-2 py-2 font-bold">
                    {r.marked}
                  </td>
                  <td className="border border-sky-900/40 px-2 py-2 font-bold">
                    {r.answeredMarked}
                  </td>
                  <td className="border border-sky-900/40 px-2 py-2 font-bold">
                    {r.notVisited}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-6 flex flex-col items-center gap-4">
          <Button
            size="lg"
            className="bg-[#0a3fd0] px-10 text-base font-bold hover:bg-[#0833ab] text-white"
            onClick={() => navigate(`/student/tests/${testId}/response-sheet`)}
          >
            <Download className="mr-2 h-4 w-4" />
            Download Your Response Sheet
          </Button>
          <p className="text-center text-sm font-bold text-slate-900">
            Are you sure you have submitted the test and downloaded the response
            sheet in PDF format ?
          </p>
          <div className="flex items-center gap-3">
            <Button
              className="bg-green-700 px-8 hover:bg-green-800 text-white"
              onClick={() => setStep("exit")}
            >
              Yes
            </Button>
            <Button
              variant="outline"
              className="px-8"
              onClick={() => setSureHint(true)}
            >
              No
            </Button>
          </div>
          {sureHint ? (
            <p className="text-xs text-slate-600">
              Please download your response sheet first, then choose Yes.
            </p>
          ) : null}
        </div>
      </div>,
    );
  }

  // ── Exit ──
  return shell(
    <div className="mx-auto mt-10 max-w-md">
    <div className="space-y-6 rounded bg-slate-100 px-6 py-8 text-center text-sm text-slate-900">
      <div>
        <p>You have successfully completed the</p>
        <p>Assessment</p>
      </div>
      <p>Please click on the below button to Exit.</p>
      <Button
        className="bg-sky-500 text-white ring-2 ring-red-600 ring-offset-2 hover:bg-sky-600"
        onClick={() => {
          try {
            sessionStorage.removeItem(cbtSummaryStorageKey(testId, uid));
          } catch {}
          navigate("/student/tests", { replace: true });
        }}
      >
        Exit Assessment
      </Button>
    </div>
      <p lang="ta" className="mt-4 rounded-xl bg-sky-200 px-5 py-4 text-sm font-medium text-slate-900">
        கணினி திரையை விட்டு வெளியேற “Exit Assessment” என்பதைக் க்ளிக் செய்யவும்.
      </p>
    </div>,
  );
}

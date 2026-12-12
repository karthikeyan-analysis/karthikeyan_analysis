import { useEffect, useMemo, useState } from "react";
import { Loader2, Star } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  DIFFICULTY_OPTIONS,
  feedbackId,
  getFeedbackSettings,
  hasFeedback,
  submitFeedback,
  type Difficulty,
} from "../../features/feedback/testFeedback";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { cn } from "../ui/utils";

export type CompletedTest = {
  testId: string;
  testTitle: string;
  startedAt?: string;
  submittedAt?: string;
  participantName?: string;
  participantEmail?: string;
};

/**
 * Asks for feedback on the first completed test that has none yet (only while
 * the admin has the form switched on). It stays open until the student answers.
 */
export function TestFeedbackPrompt({ tests }: { tests: CompletedTest[] }) {
  const { user } = useAuth();
  const uid = user?.id || "";
  const [pending, setPending] = useState<CompletedTest | null>(null);
  const [checkAgain, setCheckAgain] = useState(0);
  const [rating, setRating] = useState(0);
  const [difficulty, setDifficulty] = useState<Difficulty | "">("");
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // `tests` is a new array on every render; only re-check when its content changes.
  const key = useMemo(
    () => tests.map((t) => `${t.testId}:${t.startedAt}`).join("|"),
    [tests],
  );

  useEffect(() => {
    if (!uid || !tests.length) return;
    let cancelled = false;
    const find = async () => {
      const settings = await getFeedbackSettings();
      if (!settings.enabled) return;
      const recent = tests
        .filter((t) => (t.submittedAt || "") >= settings.enabledAt)
        .sort((a, b) =>
          (b.submittedAt || "").localeCompare(a.submittedAt || ""),
        );
      for (const t of recent) {
        if (await hasFeedback(feedbackId(t.testId, uid, t.startedAt))) continue;
        if (!cancelled) setPending(t);
        return;
      }
    };
    find().catch((e) => console.warn("Feedback check failed", e));
    return () => {
      cancelled = true;
    };
  }, [key, uid, checkAgain]);

  const close = () => {
    setPending(null);
    setRating(0);
    setDifficulty("");
    setComment("");
    setError("");
  };

  const submit = async () => {
    if (!pending || !user) return;
    if (!rating) {
      setError("Please choose a star rating.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await submitFeedback({
        id: feedbackId(pending.testId, uid, pending.startedAt),
        testId: pending.testId,
        testTitle: pending.testTitle,
        studentUid: uid,
        studentName: pending.participantName || user.name || "Student",
        studentId: user.studentId || user.studentRecordId || "",
        email: pending.participantEmail || user.email || "",
        isGuest: Boolean(user.isGuestExamParticipant),
        rating,
        difficulty,
        comment: comment.trim().slice(0, 1000),
        submittedAt: new Date().toISOString(),
      });
      close();
      setCheckAgain((n) => n + 1);
    } catch (e) {
      console.error(e);
      setError("Could not send your feedback. Check your internet and retry.");
    } finally {
      setSaving(false);
    }
  };

  if (!pending) return null;

  return (
    <AlertDialog open>
      <AlertDialogContent
        className="bg-white max-h-[90vh] overflow-y-auto"
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Your feedback</AlertDialogTitle>
          <AlertDialogDescription>
            You completed <strong>{pending.testTitle}</strong>. Please tell us
            how it went.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div>
          <p className="text-sm font-semibold text-slate-800 mb-1">
            How was the test? *
          </p>
          <div className="flex gap-1" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} star${n > 1 ? "s" : ""}`}
                onClick={() => setRating(n)}
                className="p-1"
              >
                <Star
                  className={cn(
                    "w-8 h-8",
                    n <= rating
                      ? "fill-amber-400 text-amber-400"
                      : "text-slate-300",
                  )}
                />
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-sm font-semibold text-slate-800 mb-1">
            Difficulty level
          </p>
          <div className="flex gap-2">
            {DIFFICULTY_OPTIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDifficulty(d)}
                className={cn(
                  "px-4 py-1.5 rounded-full text-sm font-semibold border-2",
                  difficulty === d
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-slate-200 text-slate-600",
                )}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="feedback-comment"
            className="text-sm font-semibold text-slate-800"
          >
            Comments or suggestions
          </label>
          <textarea
            id="feedback-comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={1000}
            rows={3}
            className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm"
            placeholder="Write here…"
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <Button
          onClick={submit}
          disabled={saving}
          className="w-full bg-indigo-600 hover:bg-indigo-700"
        >
          {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          Submit feedback
        </Button>
        {/* Only offered if sending failed, so a student is never trapped. */}
        {error.startsWith("Could not") && (
          <button
            type="button"
            onClick={close}
            className="text-sm text-slate-500 underline"
          >
            Skip for now (you will be asked again)
          </button>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert";
import { ArrowLeft, ArrowRight, Camera, CheckCircle2, ImageIcon, Loader2, Play, Trash2 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  getMySubmission,
  getWorksheet,
  removeAnswerFile,
  saveAnswer,
  startSubmission,
  submitSubmission,
  uploadAnswerImage,
} from "../../features/worksheets/worksheetApi";
import {
  answeredCount,
  formatCountdown,
  maxMarksOf,
  orderQuestions,
  submissionDeadlineMs,
  worksheetPhase,
} from "../../features/worksheets/worksheetUtils";
import type { Worksheet, WorksheetSubmission } from "../../features/worksheets/worksheetTypes";

export default function WorksheetTake() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [ws, setWs] = useState<Worksheet | null>(null);
  const [sub, setSub] = useState<WorksheetSubmission | null>(null);
  const [loading, setLoading] = useState(true);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const submittingRef = useRef(false);

  const reload = useCallback(async () => {
    if (!id || !user) return;
    const [w, s] = await Promise.all([getWorksheet(id), getMySubmission(id, user.id).catch(() => null)]);
    setWs(w);
    setSub(s);
    setLoading(false);
  }, [id, user]);
  useEffect(() => { void reload(); }, [reload]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const questions = useMemo(
    () => (ws ? orderQuestions(ws.questions, ws.settings.randomize, user?.id || "") : []),
    [ws, user?.id],
  );

  const startedMs = sub ? new Date(sub.startedAt).getTime() : 0;
  const deadline = ws && sub ? submissionDeadlineMs(ws, startedMs) : 0;
  const timeLeft = deadline - now;
  const inProgress = sub?.status === "in_progress";

  const submit = useCallback(async () => {
    if (!ws || !user || submittingRef.current) return;
    submittingRef.current = true;
    setBusy("submit");
    try {
      await submitSubmission(ws.id, user.id);
      await reload();
    } catch (e: any) {
      setError(e?.message || "Could not submit. Check your connection and try again.");
      submittingRef.current = false;
    } finally {
      setBusy(null);
    }
  }, [ws, user, reload]);

  // Time is up: close and submit what has been uploaded.
  useEffect(() => {
    if (inProgress && deadline > 0 && now >= deadline && ws?.settings.autoClose !== false) void submit();
  }, [inProgress, deadline, now, ws, submit]);

  if (loading) return <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>;
  if (!ws || !user) return <div className="text-sm text-slate-600">Worksheet not found.</div>;

  const phase = worksheetPhase(ws, now);
  const max = maxMarksOf(ws.questions);

  const start = async () => {
    setBusy("start");
    setError(null);
    try {
      await startSubmission({
        wid: ws.id,
        uid: user.id,
        studentName: user.name,
        studentId: user.studentId || "",
        studentRecordId: user.studentRecordId,
        batchId: user.batchId || ws.batchIds[0] || "",
      });
      await reload();
    } catch (e: any) {
      setError(e?.message || "Could not start the worksheet.");
    } finally {
      setBusy(null);
    }
  };

  const onFile = async (qid: string, file: File) => {
    if (!file.type.startsWith("image/")) { setError("Please choose an image."); return; }
    if (timeLeft <= 0) { setError("Time is over."); return; }
    setBusy(qid);
    setError(null);
    try {
      const previous = sub?.answers[qid];
      const answer = await uploadAnswerImage({ wid: ws.id, uid: user.id, qid, file });
      await saveAnswer(ws.id, user.id, qid, answer);
      if (previous) void removeAnswerFile(previous.path);
      await reload();
    } catch (e: any) {
      setError(e?.message || "Upload failed. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const removeAnswer = async (qid: string) => {
    const a = sub?.answers[qid];
    if (!a) return;
    setBusy(qid);
    try {
      await saveAnswer(ws.id, user.id, qid, null);
      void removeAnswerFile(a.path);
      await reload();
    } catch (e: any) {
      setError(e?.message || "Could not remove the image.");
    } finally {
      setBusy(null);
    }
  };

  // ── Not started ──
  if (!sub) {
    const blocked = phase !== "ongoing";
    return (
      <div className="space-y-4 max-w-xl">
        <Button variant="outline" onClick={() => navigate("/student/worksheets")}><ArrowLeft className="h-4 w-4 mr-1" /> Worksheets</Button>
        <Card>
          <CardContent className="pt-5 space-y-3 text-sm">
            <h1 className="text-lg font-semibold">{ws.title}</h1>
            <dl className="grid grid-cols-[120px_1fr] gap-y-1">
              <dt className="text-slate-500">Topic</dt><dd>{ws.topic || "—"}</dd>
              <dt className="text-slate-500">Total Questions</dt><dd>{ws.questions.length} ({max} marks)</dd>
              <dt className="text-slate-500">Duration</dt><dd>{ws.durationMinutes} Minutes</dd>
              <dt className="text-slate-500">Start Time</dt><dd>{new Date(ws.startAtMs).toLocaleString("en-IN")}</dd>
              <dt className="text-slate-500">End Time</dt><dd>{new Date(ws.endAtMs).toLocaleString("en-IN")}</dd>
            </dl>
            {ws.questionPaperUrl && <a className="text-indigo-700 underline" href={ws.questionPaperUrl} target="_blank" rel="noreferrer">Open question paper (PDF)</a>}
            <div className="rounded-lg bg-indigo-50 border border-indigo-100 p-3">
              <div className="font-medium mb-1">Instructions</div>
              <ul className="list-disc pl-5 space-y-0.5 text-slate-700">
                <li>Solve the worksheet manually on paper.</li>
                <li>Upload a clear image of each answer for every question.</li>
                <li>You can upload only one image per question{ws.settings.allowReupload ? " (you may replace it)" : ""}.</li>
                <li>The worksheet will automatically close when the timer ends.</li>
              </ul>
            </div>
            {error && <Alert variant="destructive"><AlertTitle>Error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
            {blocked && (
              <div className="text-amber-700">
                {phase === "upcoming" ? `Starts ${new Date(ws.startAtMs).toLocaleString("en-IN")}.` : phase === "completed" ? "This worksheet has ended." : "Not available."}
              </div>
            )}
            <Button className="w-full" disabled={blocked || busy === "start"} onClick={() => void start()}>
              {busy === "start" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Play className="h-4 w-4 mr-1" />}
              Start Worksheet
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ── Submitted / evaluated ──
  if (!inProgress) {
    return (
      <div className="space-y-4 max-w-xl">
        <Button variant="outline" onClick={() => navigate("/student/worksheets")}><ArrowLeft className="h-4 w-4 mr-1" /> Worksheets</Button>
        <Card>
          <CardContent className="pt-5 space-y-3 text-sm">
            <div className="flex items-center gap-2 text-emerald-700"><CheckCircle2 className="h-5 w-5" /> <b>Submitted</b></div>
            <p>The worksheet has ended and your response has been saved under All Worksheet.</p>
            <p className="text-slate-600">{answeredCount(ws.questions, sub.answers)} of {ws.questions.length} answers uploaded.</p>
            {sub.status === "evaluated" ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <div className="text-lg font-semibold">Marks: {sub.totalMarks} / {sub.maxMarks ?? max}</div>
                {sub.remarks && <div className="text-slate-700 mt-1">Remarks: {sub.remarks}</div>}
                <ul className="mt-2 text-xs text-slate-600">
                  {ws.questions.map((q, i) => <li key={q.id}>Q.{i + 1}: {sub.marks?.[q.id] ?? 0} / {q.marks}</li>)}
                </ul>
              </div>
            ) : (
              <div className="text-slate-500">Waiting for evaluation.</div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // ── In progress ──
  const visible = ws.settings.oneByOne ? [questions[index]] : questions;
  const lastIndex = questions.length - 1;
  return (
    <div className="space-y-4 max-w-2xl">
      <div className="sticky top-0 z-10 flex items-center justify-between rounded-lg border bg-white px-4 py-2 shadow-sm">
        <div className="text-sm font-medium truncate">{ws.title}</div>
        <div className={`font-mono text-lg ${timeLeft < 5 * 60_000 ? "text-rose-600" : "text-slate-900"}`}>Time Left: {formatCountdown(timeLeft)}</div>
      </div>
      {error && <Alert variant="destructive"><AlertTitle>Error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}

      {visible.map((q) => {
        const qi = questions.findIndex((x) => x.id === q.id);
        const answer = sub.answers[q.id];
        const locked = !!answer && !ws.settings.allowReupload;
        return (
          <Card key={q.id}>
            <CardContent className="pt-5 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="rounded bg-indigo-600 px-2 py-0.5 text-white">Q. {qi + 1} of {questions.length}</span>
                <span className="text-slate-500">{q.marks} mark{q.marks === 1 ? "" : "s"}</span>
              </div>
              <div className="text-sm whitespace-pre-wrap">{q.text}</div>
              {q.imageUrl && <img src={q.imageUrl} alt="" className="max-h-64 rounded border" />}
              <div className="text-sm font-medium">Your Answer (Upload Image) *</div>
              {answer ? (
                <div className="space-y-2">
                  <img src={answer.url} alt="Your answer" className="max-h-72 rounded border" />
                  <div className="flex items-center gap-2 text-emerald-700 text-sm"><CheckCircle2 className="h-4 w-4" /> Answer Uploaded</div>
                </div>
              ) : null}
              {!locked && (
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex">
                    <input type="file" accept="image/*" capture="environment" className="hidden" disabled={busy !== null}
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void onFile(q.id, f); }} />
                    <span className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-3 py-2 text-sm hover:bg-slate-50">
                      {busy === q.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />} Take Photo
                    </span>
                  </label>
                  <label className="inline-flex">
                    <input type="file" accept="image/*" className="hidden" disabled={busy !== null}
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void onFile(q.id, f); }} />
                    <span className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-3 py-2 text-sm hover:bg-slate-50">
                      <ImageIcon className="h-4 w-4" /> Choose from Gallery
                    </span>
                  </label>
                  {answer && ws.settings.allowReupload && (
                    <Button type="button" variant="ghost" className="text-rose-600" disabled={busy !== null} onClick={() => void removeAnswer(q.id)}>
                      <Trash2 className="h-4 w-4 mr-1" /> Remove
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      <div className="flex items-center justify-between gap-2">
        {ws.settings.oneByOne ? (
          <>
            <Button variant="outline" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}><ArrowLeft className="h-4 w-4 mr-1" /> Prev</Button>
            {index < lastIndex ? (
              <Button onClick={() => setIndex((i) => i + 1)}>Save & Next <ArrowRight className="h-4 w-4 ml-1" /></Button>
            ) : (
              <Button className="bg-emerald-600 hover:bg-emerald-700" disabled={busy !== null} onClick={() => { if (window.confirm(`Submit now? ${answeredCount(questions, sub.answers)} of ${questions.length} answers uploaded.`)) void submit(); }}>
                {busy === "submit" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null} Submit Worksheet
              </Button>
            )}
          </>
        ) : (
          <Button className="ml-auto bg-emerald-600 hover:bg-emerald-700" disabled={busy !== null} onClick={() => { if (window.confirm(`Submit now? ${answeredCount(questions, sub.answers)} of ${questions.length} answers uploaded.`)) void submit(); }}>
            Submit Worksheet
          </Button>
        )}
      </div>
    </div>
  );
}

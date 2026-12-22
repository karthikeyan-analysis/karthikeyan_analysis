import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Textarea } from "../../components/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert";
import { ArrowLeft, ArrowRight, FileUp, ImagePlus, Loader2, Plus, Send, Trash2 } from "lucide-react";
import { useData } from "../../context/DataContext";
import { useAuth } from "../../context/AuthContext";
import { storage } from "../../../config/firebase";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import {
  getWorksheet,
  newWorksheetId,
  saveWorksheet,
  uploadWorksheetQuestionImage,
} from "../../features/worksheets/worksheetApi";
import {
  combineDateTime,
  maxMarksOf,
  validateWorksheetForPublish,
} from "../../features/worksheets/worksheetUtils";
import {
  DEFAULT_WORKSHEET_SETTINGS,
  type Worksheet,
  type WorksheetQuestion,
  type WorksheetSettings,
} from "../../features/worksheets/worksheetTypes";
import { cn } from "../../components/ui/utils";

const STEPS = ["Details", "Add Questions", "Settings", "Publish"] as const;

const pad = (n: number) => String(n).padStart(2, "0");
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const newQid = () => `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

interface Form {
  title: string;
  topic: string;
  subject: string;
  batchIds: string[];
  durationMinutes: string;
  date: string;
  startTime: string;
  endTime: string;
  questions: WorksheetQuestion[];
  questionPaperUrl: string;
  settings: WorksheetSettings;
}

function blankForm(): Form {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(9, 30, 0, 0);
  const end = new Date(start.getTime() + 90 * 60_000);
  return {
    title: "",
    topic: "",
    subject: "",
    batchIds: [],
    durationMinutes: "90",
    date: toDateInput(start),
    startTime: toTimeInput(start),
    endTime: toTimeInput(end),
    questions: [],
    questionPaperUrl: "",
    settings: { ...DEFAULT_WORKSHEET_SETTINGS },
  };
}

function formFromWorksheet(ws: Worksheet): Form {
  const s = new Date(ws.startAtMs);
  const e = new Date(ws.endAtMs);
  return {
    title: ws.title,
    topic: ws.topic,
    subject: ws.subject,
    batchIds: ws.batchIds,
    durationMinutes: String(ws.durationMinutes),
    date: toDateInput(s),
    startTime: toTimeInput(s),
    endTime: toTimeInput(e),
    questions: ws.questions,
    questionPaperUrl: ws.questionPaperUrl || "",
    settings: { ...DEFAULT_WORKSHEET_SETTINGS, ...ws.settings },
  };
}

export default function WorksheetEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { batches } = useData();
  const { user } = useAuth();
  const isNew = !id;
  const [wid] = useState(() => id || newWorksheetId());
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>(blankForm);
  const [existing, setExisting] = useState<Worksheet | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [busyUpload, setBusyUpload] = useState<string | null>(null);
  const [bulkCount, setBulkCount] = useState("10");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    void getWorksheet(id).then((ws) => {
      if (ws) {
        setExisting(ws);
        setForm(formFromWorksheet(ws));
      }
      setLoading(false);
    });
  }, [id]);

  const patch = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));
  const patchQuestion = (qid: string, p: Partial<WorksheetQuestion>) =>
    setForm((f) => ({ ...f, questions: f.questions.map((q) => (q.id === qid ? { ...q, ...p } : q)) }));

  const subjectOptions = useMemo(() => {
    const set = new Set<string>();
    batches.filter((b) => form.batchIds.includes(b.id)).forEach((b) => b.subjects?.forEach((s) => s.trim() && set.add(s.trim())));
    return [...set];
  }, [batches, form.batchIds]);

  const start = combineDateTime(form.date, form.startTime);
  const end = combineDateTime(form.date, form.endTime);

  const draft = (status: "draft" | "published"): Omit<Worksheet, "createdAt" | "updatedAt"> => ({
    id: wid,
    title: form.title.trim(),
    topic: form.topic.trim(),
    subject: form.subject.trim(),
    batchIds: form.batchIds,
    durationMinutes: Math.floor(Number(form.durationMinutes)) || 0,
    startAt: start ? start.toISOString() : "",
    endAt: end ? end.toISOString() : "",
    startAtMs: start ? start.getTime() : NaN,
    endAtMs: end ? end.getTime() : NaN,
    status,
    settings: form.settings,
    questions: form.questions,
    questionPaperUrl: form.questionPaperUrl || undefined,
    createdBy: existing?.createdBy ?? user?.id,
    createdByName: existing?.createdByName ?? user?.name,
    publishedAt: existing?.publishedAt,
  });

  const issues = validateWorksheetForPublish(draft("published"));

  const save = async (status: "draft" | "published") => {
    setError(null);
    const d = draft(status);
    if (status === "published" && issues.length) {
      setError(issues[0].message);
      return;
    }
    if (!d.title) {
      setError("Enter a worksheet title first.");
      setStep(0);
      return;
    }
    if (!Number.isFinite(d.startAtMs) || !Number.isFinite(d.endAtMs)) {
      // A draft still needs a valid schedule because rules compare these numbers.
      setError("Pick a valid date, start time and end time.");
      setStep(0);
      return;
    }
    setSaving(true);
    try {
      await saveWorksheet(d, isNew && !existing);
      navigate("/admin/worksheets");
    } catch (e: any) {
      setError(e?.message || "Could not save the worksheet.");
    } finally {
      setSaving(false);
    }
  };

  const addQuestions = (n: number) =>
    setForm((f) => ({
      ...f,
      questions: [
        ...f.questions,
        ...Array.from({ length: n }, () => ({ id: newQid(), text: "", marks: 1 })),
      ],
    }));

  const uploadQuestionImage = async (qid: string, file: File) => {
    setBusyUpload(qid);
    try {
      patchQuestion(qid, { imageUrl: await uploadWorksheetQuestionImage(wid, file) });
    } catch (e: any) {
      setError(e?.message || "Image upload failed.");
    } finally {
      setBusyUpload(null);
    }
  };

  const uploadPaper = async (file: File) => {
    if (file.type !== "application/pdf") {
      setError("Please choose a PDF file.");
      return;
    }
    setBusyUpload("paper");
    try {
      const r = ref(storage, `worksheetQuestions/${wid}/paper_${Date.now()}.pdf`);
      await uploadBytes(r, file, { contentType: "application/pdf" });
      patch({ questionPaperUrl: await getDownloadURL(r) });
    } catch (e: any) {
      setError(e?.message || "PDF upload failed.");
    } finally {
      setBusyUpload(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading worksheet…
      </div>
    );
  }

  const windowMinutes = start && end ? Math.round((end.getTime() - start.getTime()) / 60_000) : 0;

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{isNew ? "Create Worksheet" : "Edit Worksheet"}</h1>
          <p className="text-xs text-slate-500">Students solve on paper and upload a photo of each answer.</p>
        </div>
        <Button variant="outline" onClick={() => navigate("/admin/worksheets")}>
          <ArrowLeft className="h-4 w-4 mr-1" /> All Worksheets
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {STEPS.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => setStep(i)}
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
              i === step ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-700 hover:bg-slate-50",
            )}
          >
            <span className={cn("h-5 w-5 rounded-full text-xs flex items-center justify-center", i === step ? "bg-white/20" : "bg-slate-100")}>
              {i + 1}
            </span>
            {label}
          </button>
        ))}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Cannot continue</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {step === 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Worksheet details</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Worksheet Title *</Label>
                <Input value={form.title} onChange={(e) => patch({ title: e.target.value })} placeholder="WS – 07 (Probability)" />
              </div>
              <div className="space-y-1.5">
                <Label>Topic</Label>
                <Input value={form.topic} onChange={(e) => patch({ topic: e.target.value })} placeholder="Probability" />
              </div>
              <div className="space-y-1.5">
                <Label>Subject *</Label>
                <Input list="ws-subjects" value={form.subject} onChange={(e) => patch({ subject: e.target.value })} placeholder="Statistics" />
                <datalist id="ws-subjects">
                  {subjectOptions.map((s) => <option key={s} value={s} />)}
                </datalist>
              </div>
              <div className="space-y-1.5">
                <Label>Duration (minutes) *</Label>
                <Input type="number" min={1} value={form.durationMinutes} onChange={(e) => patch({ durationMinutes: e.target.value })} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Batches *</Label>
              <div className="rounded-lg border divide-y max-h-48 overflow-auto">
                {batches.map((b) => (
                  <label key={b.id} className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={form.batchIds.includes(b.id)}
                      onChange={(e) =>
                        patch({ batchIds: e.target.checked ? [...form.batchIds, b.id] : form.batchIds.filter((x) => x !== b.id) })
                      }
                    />
                    {b.name}
                  </label>
                ))}
                {batches.length === 0 && <div className="px-3 py-2 text-sm text-slate-500">No batches yet.</div>}
              </div>
              <div className="text-xs text-indigo-700">Selected: {form.batchIds.length} Batches</div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Start Date *</Label>
                <Input type="date" value={form.date} onChange={(e) => patch({ date: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Start Time *</Label>
                <Input type="time" value={form.startTime} onChange={(e) => patch({ startTime: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>End Time *</Label>
                <Input type="time" value={form.endTime} onChange={(e) => patch({ endTime: e.target.value })} />
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Window: {windowMinutes > 0 ? `${windowMinutes} min` : "invalid"}. Each student gets {form.durationMinutes || 0} minutes after pressing Start, never past the end time.
            </p>
          </CardContent>
        </Card>
      )}

      {step === 1 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Add questions</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <Button type="button" onClick={() => addQuestions(1)}>
                <Plus className="h-4 w-4 mr-1" /> Add Manually (Type Question)
              </Button>
              <div className="flex items-end gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Add blank questions</Label>
                  <Input className="w-24" type="number" min={1} max={100} value={bulkCount} onChange={(e) => setBulkCount(e.target.value)} />
                </div>
                <Button type="button" variant="outline" onClick={() => addQuestions(Math.min(100, Math.max(1, Number(bulkCount) || 1)))}>Add</Button>
              </div>
              <label className="inline-flex">
                <input type="file" accept="application/pdf" className="hidden" onChange={(e) => e.target.files?.[0] && void uploadPaper(e.target.files[0])} />
                <span className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-3 py-2 text-sm hover:bg-slate-50">
                  {busyUpload === "paper" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
                  Upload PDF (Question Set)
                </span>
              </label>
            </div>
            {form.questionPaperUrl && (
              <div className="text-xs text-emerald-700 flex items-center gap-3">
                Question paper PDF attached.{" "}
                <a className="underline" href={form.questionPaperUrl} target="_blank" rel="noreferrer">Open</a>
                <button type="button" className="text-rose-600 underline" onClick={() => patch({ questionPaperUrl: "" })}>Remove</button>
              </div>
            )}

            <div className="rounded-lg bg-indigo-50 border border-indigo-100 px-3 py-2 text-sm text-indigo-900">
              Total Questions: <b>{form.questions.length}</b> · Total Marks: <b>{maxMarksOf(form.questions)}</b>
            </div>

            {form.questions.length === 0 && <div className="text-sm text-slate-500">No questions yet.</div>}
            {form.questions.map((q, i) => (
              <div key={q.id} className="rounded-lg border p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold">Q.{i + 1}</div>
                  <div className="flex items-center gap-2">
                    <Label className="text-xs">Marks</Label>
                    <Input
                      className="w-20 h-8"
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={q.marks}
                      onChange={(e) => patchQuestion(q.id, { marks: Number(e.target.value) })}
                    />
                    <Button type="button" size="icon" variant="ghost" className="text-rose-600"
                      onClick={() => setForm((f) => ({ ...f, questions: f.questions.filter((x) => x.id !== q.id) }))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <Textarea rows={2} value={q.text} onChange={(e) => patchQuestion(q.id, { text: e.target.value })} placeholder="Type the question…" />
                <div className="flex items-center gap-3">
                  <label className="inline-flex">
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void uploadQuestionImage(q.id, e.target.files[0])} />
                    <span className="inline-flex cursor-pointer items-center gap-1 text-xs text-indigo-700 hover:underline">
                      {busyUpload === q.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                      {q.imageUrl ? "Replace image" : "Add image"}
                    </span>
                  </label>
                  {q.imageUrl && (
                    <>
                      <img src={q.imageUrl} alt="" className="h-12 rounded border" />
                      <button type="button" className="text-xs text-rose-600 underline" onClick={() => patchQuestion(q.id, { imageUrl: undefined })}>Remove image</button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Submission settings</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-slate-600">Answer submission: upload an image per question.</p>
            {([
              ["autoClose", "Auto-close worksheet when time ends"],
              ["oneByOne", "Show questions one by one"],
              ["randomize", "Randomize questions"],
              ["allowReupload", "Allow re-upload / edit answer"],
            ] as const).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.settings[key]}
                  onChange={(e) => patch({ settings: { ...form.settings, [key]: e.target.checked } })}
                />
                {label}
              </label>
            ))}
            <p className="text-xs text-slate-500">
              The time limit is always enforced by the server: late uploads and late submissions are refused even if the screen is left open.
            </p>
          </CardContent>
        </Card>
      )}

      {step === 3 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Review & publish</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <dl className="grid grid-cols-[130px_1fr] gap-y-1">
              <dt className="text-slate-500">Title</dt><dd>{form.title || "—"}</dd>
              <dt className="text-slate-500">Subject / Topic</dt><dd>{form.subject || "—"} / {form.topic || "—"}</dd>
              <dt className="text-slate-500">Batches</dt>
              <dd>{batches.filter((b) => form.batchIds.includes(b.id)).map((b) => b.name).join(", ") || "—"}</dd>
              <dt className="text-slate-500">Questions</dt><dd>{form.questions.length} ({maxMarksOf(form.questions)} marks)</dd>
              <dt className="text-slate-500">Duration</dt><dd>{form.durationMinutes} min</dd>
              <dt className="text-slate-500">Window</dt>
              <dd>{start && end ? `${start.toLocaleString("en-IN")} → ${end.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}` : "—"}</dd>
            </dl>
            {issues.length > 0 ? (
              <Alert variant="destructive">
                <AlertTitle>Fix before publishing</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-5">{issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>
                </AlertDescription>
              </Alert>
            ) : (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800">Ready to publish.</div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" disabled={saving} onClick={() => void save("draft")}>Save as Draft</Button>
          {step < 3 ? (
            <Button onClick={() => setStep((s) => s + 1)}>Next <ArrowRight className="h-4 w-4 ml-1" /></Button>
          ) : (
            <Button className="bg-indigo-600 hover:bg-indigo-700" disabled={saving || issues.length > 0} onClick={() => void save("published")}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Send className="h-4 w-4 mr-1" />}
              Save & Publish
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

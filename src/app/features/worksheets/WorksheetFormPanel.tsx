/**
 * "Create / Edit Worksheet" side panel: Details → Add Questions → Settings →
 * Publish, with Save as Draft and Save & Publish.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, CalendarDays, ChevronDown, FileUp, ImagePlus, Info, Loader2, Plus, Send, Settings, Trash2 } from "lucide-react";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { storage } from "../../../config/firebase";
import { useData } from "../../context/DataContext";
import { useAuth } from "../../context/AuthContext";
import { KaButton, KaField, KaPanel, kaInput } from "../../components/ka/ui";
import { cn } from "../../components/ui/utils";
import { subjectOptions } from "../classContent/subjects";
import { getWorksheet, newWorksheetId, saveWorksheet, uploadWorksheetQuestionImage } from "./worksheetApi";
import { combineDateTime, maxMarksOf, resizeQuestions, validateWorksheetForPublish } from "./worksheetUtils";
import { DEFAULT_WORKSHEET_SETTINGS, type Worksheet, type WorksheetQuestion, type WorksheetSettings } from "./worksheetTypes";

const STEPS = ["Details", "Add Questions", "Settings", "Publish"] as const;

const pad = (n: number) => String(n).padStart(2, "0");
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const newQuestion = (): WorksheetQuestion => ({ id: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, text: "", marks: 1 });

interface Form {
  title: string;
  topic: string;
  subject: string;
  batchIds: string[];
  durationMinutes: string;
  questionCount: string;
  date: string;
  startTime: string;
  endTime: string;
  questions: WorksheetQuestion[];
  questionPaperUrl: string;
  settings: WorksheetSettings;
}

function blankForm(batchId: string): Form {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(9, 30, 0, 0);
  const end = new Date(start.getTime() + 90 * 60_000);
  return {
    title: "",
    topic: "",
    subject: "Statistics",
    batchIds: batchId ? [batchId] : [],
    durationMinutes: "90",
    questionCount: "10",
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
    questionCount: String(ws.questions.length),
    date: toDateInput(s),
    startTime: toTimeInput(s),
    endTime: toTimeInput(e),
    questions: ws.questions,
    questionPaperUrl: ws.questionPaperUrl || "",
    settings: { ...DEFAULT_WORKSHEET_SETTINGS, ...ws.settings },
  };
}

const SETTING_LABELS: [keyof WorksheetSettings, string][] = [
  ["oneByOne", "Show Questions One by One"],
  ["autoClose", "Auto Close Worksheet when Time Ends"],
  ["randomize", "Randomize Questions"],
  ["allowReupload", "Allow Re-upload / Edit Answer"],
];

export default function WorksheetFormPanel({
  worksheetId,
  defaultBatchId,
  onSaved,
  onCancel,
}: {
  /** Undefined while creating a new one. */
  worksheetId?: string;
  defaultBatchId?: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { batches } = useData();
  const { user } = useAuth();
  const [wid, setWid] = useState(() => worksheetId || newWorksheetId());
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>(() => blankForm(defaultBatchId || ""));
  const [existing, setExisting] = useState<Worksheet | null>(null);
  const [loading, setLoading] = useState(Boolean(worksheetId));
  const [saving, setSaving] = useState(false);
  const [busyUpload, setBusyUpload] = useState<string | null>(null);

  useEffect(() => {
    setStep(0);
    setExisting(null);
    if (!worksheetId) {
      setWid(newWorksheetId());
      setForm(blankForm(defaultBatchId || ""));
      setLoading(false);
      return;
    }
    let cancelled = false;
    setWid(worksheetId);
    setLoading(true);
    getWorksheet(worksheetId)
      .then((ws) => {
        if (cancelled || !ws) return;
        setExisting(ws);
        setForm(formFromWorksheet(ws));
      })
      .catch((e) => toast.error(e?.message || "Could not load the worksheet."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // defaultBatchId only seeds a new form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worksheetId]);

  const patch = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));
  const patchQuestion = (qid: string, p: Partial<WorksheetQuestion>) =>
    setForm((f) => ({ ...f, questions: f.questions.map((q) => (q.id === qid ? { ...q, ...p } : q)) }));

  /** Makes the question list match "No. of Questions" without discarding anything typed. */
  const applyCount = (f: Form): Form => {
    const questions = resizeQuestions(f.questions, Number(f.questionCount), newQuestion);
    return { ...f, questions, questionCount: String(questions.length || f.questionCount) };
  };
  const goStep = (next: number) => {
    setForm(applyCount);
    setStep(next);
  };

  const subjects = subjectOptions(batches, form.batchIds.length ? form.batchIds : undefined);
  const start = combineDateTime(form.date, form.startTime);
  const end = combineDateTime(form.date, form.endTime);

  const draft = (f: Form, status: "draft" | "published"): Omit<Worksheet, "createdAt" | "updatedAt"> => ({
    id: wid,
    title: f.title.trim(),
    topic: f.topic.trim(),
    subject: f.subject.trim(),
    batchIds: f.batchIds,
    durationMinutes: Math.floor(Number(f.durationMinutes)) || 0,
    startAt: start ? start.toISOString() : "",
    endAt: end ? end.toISOString() : "",
    startAtMs: start ? start.getTime() : NaN,
    endAtMs: end ? end.getTime() : NaN,
    status,
    settings: f.settings,
    questions: f.questions,
    questionPaperUrl: f.questionPaperUrl || undefined,
    createdBy: existing?.createdBy ?? user?.id,
    createdByName: existing?.createdByName ?? user?.name,
    publishedAt: existing?.publishedAt,
  });

  const issues = validateWorksheetForPublish(draft(applyCount(form), "published"));

  const save = async (status: "draft" | "published") => {
    const ready = applyCount(form);
    setForm(ready);
    const d = draft(ready, status);
    if (status === "published") {
      const problem = validateWorksheetForPublish(d)[0];
      if (problem) {
        toast.error(problem.message);
        setStep(problem.field.startsWith("q") ? 1 : 0);
        return;
      }
    }
    if (!d.title) {
      toast.error("Enter a worksheet title first.");
      return setStep(0);
    }
    if (!Number.isFinite(d.startAtMs) || !Number.isFinite(d.endAtMs)) {
      // A draft still needs a valid schedule because the rules compare these numbers.
      toast.error("Pick a valid date, start time and end time.");
      return setStep(0);
    }
    setSaving(true);
    try {
      await saveWorksheet(d, !existing);
      toast.success(status === "published" ? "Worksheet published" : "Saved as draft");
      if (!worksheetId) {
        setWid(newWorksheetId());
        setForm(blankForm(defaultBatchId || ""));
        setStep(0);
      }
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || "Could not save the worksheet.");
    } finally {
      setSaving(false);
    }
  };

  const upload = async (key: string, run: () => Promise<void>) => {
    setBusyUpload(key);
    try {
      await run();
    } catch (e: any) {
      toast.error(e?.message || "Upload failed.");
    } finally {
      setBusyUpload(null);
    }
  };

  const uploadPaper = (file: File) => {
    if (file.type !== "application/pdf") return void toast.error("Please choose a PDF file.");
    void upload("paper", async () => {
      const r = ref(storage, `worksheetQuestions/${wid}/paper_${Date.now()}.pdf`);
      await uploadBytes(r, file, { contentType: "application/pdf" });
      patch({ questionPaperUrl: await getDownloadURL(r) });
    });
  };

  const scheduleBlock = (
    <div className="overflow-hidden rounded-xl border border-[#E6E2F6]">
      <p className="flex items-center gap-2 bg-ka-lav px-3 py-2 text-[13px] font-bold text-ka-ink">
        <CalendarDays className="h-4 w-4 text-ka-purple" /> Schedule & Availability
      </p>
      <div className="grid gap-2 p-3 sm:grid-cols-3">
        <KaField label="Start Date" required>
          <input type="date" className={kaInput} value={form.date} onChange={(e) => patch({ date: e.target.value })} />
        </KaField>
        <KaField label="Start Time" required>
          <input type="time" className={kaInput} value={form.startTime} onChange={(e) => patch({ startTime: e.target.value })} />
        </KaField>
        <KaField label="End Time" required>
          <input type="time" className={kaInput} value={form.endTime} onChange={(e) => patch({ endTime: e.target.value })} />
        </KaField>
      </div>
    </div>
  );

  const settingsBlock = (
    <div className="overflow-hidden rounded-xl border border-[#E6E2F6]">
      <p className="flex items-center gap-2 bg-ka-lav px-3 py-2 text-[13px] font-bold text-ka-ink">
        <Settings className="h-4 w-4 text-ka-purple" /> Submission Settings
      </p>
      <div className="grid gap-x-3 gap-y-2 p-3 text-[12px] font-semibold text-slate-800 sm:grid-cols-2">
        <label className="flex items-start gap-2" title="Students always answer by uploading a photo of each written answer.">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#4C1DB5]" checked readOnly />
          <span>
            Answer Submission : Upload Image (Per Question) <Info className="inline h-3.5 w-3.5 text-slate-500" />
          </span>
        </label>
        {SETTING_LABELS.map(([key, label]) => (
          <label key={key} className="flex cursor-pointer items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[#4C1DB5]"
              checked={form.settings[key]}
              onChange={(e) => patch({ settings: { ...form.settings, [key]: e.target.checked } })}
            />
            {label}
          </label>
        ))}
      </div>
    </div>
  );

  return (
    <KaPanel
      title={
        <>
          <button type="button" aria-label="Back to new worksheet" className="rounded p-1 hover:bg-ka-lav" onClick={onCancel}>
            <ArrowLeft className="h-4 w-4" />
          </button>
          Create / Edit Worksheet
        </>
      }
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {STEPS.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => goStep(i)}
            aria-current={step === i ? "step" : undefined}
            className={cn("flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1.5 text-[11px] font-bold", step === i ? "bg-ka-lav text-ka-purple" : "bg-[#F6F5FB] text-slate-600")}
          >
            <span className={cn("flex h-5 w-5 items-center justify-center rounded-full text-[10px]", step === i ? "bg-ka-purple text-white" : "bg-slate-300 text-white")}>{i + 1}</span>
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading worksheet…
        </p>
      ) : (
        <div className="space-y-3">
          {step === 0 && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <KaField label="Worksheet Title" required>
                  <input className={kaInput} value={form.title} onChange={(e) => patch({ title: e.target.value })} placeholder="WS – 03 : Statistics" />
                </KaField>
                <KaField label="Topic">
                  <input className={kaInput} value={form.topic} onChange={(e) => patch({ topic: e.target.value })} placeholder="Probability" />
                </KaField>
                <KaField label="Subject" required>
                  <select className={kaInput} value={form.subject} onChange={(e) => patch({ subject: e.target.value })}>
                    {(subjects.includes(form.subject) ? subjects : [form.subject, ...subjects]).map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </KaField>
                <KaField label="No. of Questions" required>
                  <input type="number" min={1} max={100} className={kaInput} value={form.questionCount} onChange={(e) => patch({ questionCount: e.target.value })} />
                </KaField>
                <div>
                  <p className="mb-1 text-[12px] font-bold text-slate-800">
                    Batch<span className="text-red-600">*</span>
                  </p>
                  <details className="relative">
                    <summary className={cn(kaInput, "flex cursor-pointer list-none items-center justify-between gap-2")}>
                      <span className="truncate">{batches.filter((b) => form.batchIds.includes(b.id)).map((b) => b.name).join(", ") || "Select batch"}</span>
                      <ChevronDown className="h-4 w-4 shrink-0" />
                    </summary>
                    <div className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-[#DDD8F3] bg-white p-2 shadow-lg">
                      {batches.map((b) => (
                        <label key={b.id} className="flex cursor-pointer items-center gap-2 px-1 py-1 text-[13px]">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-[#4C1DB5]"
                            checked={form.batchIds.includes(b.id)}
                            onChange={(e) => patch({ batchIds: e.target.checked ? [...form.batchIds, b.id] : form.batchIds.filter((x) => x !== b.id) })}
                          />
                          {b.name}
                        </label>
                      ))}
                    </div>
                  </details>
                </div>
                <KaField label="Duration" required>
                  <span className="flex gap-2">
                    <input type="number" min={1} className={kaInput} value={form.durationMinutes} onChange={(e) => patch({ durationMinutes: e.target.value })} />
                    <span className="flex h-9 items-center rounded-lg bg-[#F1F0F7] px-3 text-xs font-bold text-slate-700">Minutes</span>
                  </span>
                </KaField>
              </div>
              {scheduleBlock}
              {settingsBlock}
            </>
          )}

          {step === 1 && (
            <>
              <div className="flex flex-wrap gap-2">
                <KaButton size="sm" icon={Plus} onClick={() => setForm((f) => ({ ...f, questions: [...f.questions, newQuestion()], questionCount: String(f.questions.length + 1) }))}>
                  Add Question
                </KaButton>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-ka-purple/60 px-3 text-xs font-semibold text-ka-purple hover:bg-ka-lav">
                  <input type="file" accept="application/pdf" className="hidden" onChange={(e) => e.target.files?.[0] && uploadPaper(e.target.files[0])} />
                  {busyUpload === "paper" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
                  Upload PDF (Question Set)
                </label>
              </div>
              {form.questionPaperUrl && (
                <p className="flex flex-wrap items-center gap-3 text-xs font-semibold text-green-700">
                  Question paper PDF attached.
                  <a className="underline" href={form.questionPaperUrl} target="_blank" rel="noreferrer">
                    Open
                  </a>
                  <button type="button" className="text-red-600 underline" onClick={() => patch({ questionPaperUrl: "" })}>
                    Remove
                  </button>
                </p>
              )}
              <p className="rounded-lg bg-ka-lav px-3 py-2 text-[13px] font-semibold text-ka-ink">
                Total Questions: <b>{form.questions.length}</b> · Total Marks: <b>{maxMarksOf(form.questions)}</b>
              </p>
              <div className="max-h-[55vh] space-y-2 overflow-auto pr-1">
                {form.questions.map((q, i) => (
                  <div key={q.id} className="space-y-2 rounded-xl border border-[#E6E2F6] p-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[13px] font-extrabold text-ka-ink">Q.{i + 1}</p>
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        Marks
                        <input type="number" min={0.5} step={0.5} aria-label={`Marks for question ${i + 1}`} className={cn(kaInput, "h-8 w-20")} value={q.marks} onChange={(e) => patchQuestion(q.id, { marks: Number(e.target.value) })} />
                        <button
                          type="button"
                          aria-label={`Remove question ${i + 1}`}
                          className="rounded p-1 text-red-600 hover:bg-red-50"
                          onClick={() => setForm((f) => ({ ...f, questions: f.questions.filter((x) => x.id !== q.id), questionCount: String(f.questions.length - 1) }))}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <textarea className={cn(kaInput, "h-16 py-2")} value={q.text} onChange={(e) => patchQuestion(q.id, { text: e.target.value })} placeholder={form.questionPaperUrl ? "Optional: the question is in the PDF" : "Type the question…"} />
                    <div className="flex items-center gap-3 text-xs font-semibold text-ka-purple">
                      <label className="inline-flex cursor-pointer items-center gap-1 hover:underline">
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void upload(q.id, async () => patchQuestion(q.id, { imageUrl: await uploadWorksheetQuestionImage(wid, file) }));
                          }}
                        />
                        {busyUpload === q.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                        {q.imageUrl ? "Replace image" : "Add image"}
                      </label>
                      {q.imageUrl && (
                        <>
                          <img src={q.imageUrl} alt="" className="h-10 rounded border" />
                          <button type="button" className="text-red-600 underline" onClick={() => patchQuestion(q.id, { imageUrl: "" })}>
                            Remove image
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              {settingsBlock}
              <p className="text-xs text-slate-500">The time limit is enforced by the server: late uploads and late submissions are refused even if the screen is left open.</p>
              {scheduleBlock}
            </>
          )}

          {step === 3 && (
            <>
              <dl className="grid grid-cols-[120px_1fr] gap-y-1 text-[13px]">
                {(
                  [
                    ["Title", form.title || "—"],
                    ["Subject / Topic", `${form.subject} / ${form.topic || "—"}`],
                    ["Batches", batches.filter((b) => form.batchIds.includes(b.id)).map((b) => b.name).join(", ") || "—"],
                    ["Questions", `${form.questions.length} (${maxMarksOf(form.questions)} marks)`],
                    ["Duration", `${form.durationMinutes} Minutes`],
                    [
                      "Schedule",
                      start && end
                        ? `${start.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })} | ${start.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} – ${end.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`
                        : "—",
                    ],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="font-bold text-ka-ink">{k}</dt>
                    <dd>: {v}</dd>
                  </div>
                ))}
              </dl>
              {issues.length > 0 ? (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  Fix before publishing:
                  <ul className="list-disc pl-5">
                    {issues.slice(0, 6).map((i, k) => (
                      <li key={k}>{i.message}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="rounded-lg bg-green-50 px-3 py-2 text-sm font-bold text-green-700">Ready to publish.</p>
              )}
            </>
          )}

          <div className="grid grid-cols-3 gap-2 pt-2">
            <KaButton variant="soft" onClick={onCancel}>
              Cancel
            </KaButton>
            <KaButton variant="outline" disabled={saving} onClick={() => void save("draft")}>
              Save as Draft
            </KaButton>
            <KaButton icon={Send} disabled={saving} onClick={() => void save("published")}>
              Save & Publish
            </KaButton>
          </div>
        </div>
      )}
    </KaPanel>
  );
}

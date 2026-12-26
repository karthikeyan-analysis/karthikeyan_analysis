/**
 * Step 2 "Add Questions": type one question, upload an Excel sheet, or pick from
 * the Question Bank. Every route saves straight into the test.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Database, Download, Eye, FileSpreadsheet, ImagePlus, Import, Loader2, PenLine, Save, X } from "lucide-react";
import { KaButton, KaEmpty, KaField, KaPanel, kaInput } from "../ka/ui";
import { cn } from "../ui/utils";
import { formatPartLabel } from "../../features/exams/examScoring";
import { QUESTION_MARK_OPTIONS, formatMarksLabel } from "../../features/exams/examMarks";
import { NOT_KNOWN_OPTION, OPTION_LETTERS, type SheetQuestion } from "../../features/exams/questionRows";
import { downloadQuestionTemplate, listBankQuestions, readQuestionSheet, type BankQuestion } from "../../features/exams/questionBankApi";
import { applyRichAction, plainText, type RichAction } from "../../features/exams/richText";
import type { ExamPart } from "../../features/exams/types";

export interface NewQuestionInput {
  text: string;
  options: string[];
  correctIndex: number | null;
  explanation: string;
  marks: number;
  imageFile?: File | null;
  imageUrl?: string;
  partId?: string;
}

const RICH: { action: RichAction; label: React.ReactNode; title: string }[] = [
  { action: "b", label: <b>B</b>, title: "Bold" },
  { action: "i", label: <i>I</i>, title: "Italic" },
  { action: "u", label: <u>U</u>, title: "Underline" },
  { action: "sup", label: "x²", title: "Superscript" },
  { action: "sub", label: "x₂", title: "Subscript" },
  { action: "bullet", label: "•≡", title: "Bulleted list" },
  { action: "number", label: "1≡", title: "Numbered list" },
  { action: "sigma", label: "Σ", title: "Insert Σ" },
];

const blank = () => ({
  text: "",
  options: ["", "", "", "", NOT_KNOWN_OPTION],
  correct: 0,
  explain: false,
  explanation: "",
  imageFile: null as File | null,
});

type Mode = "manual" | "excel" | "bank";

export default function AddQuestionPanel({
  parts,
  savedCount,
  marksForPart,
  disabled,
  canImport,
  onImport,
  onPreview,
  onSave,
}: {
  /** Undefined for single-block tests. */
  parts?: ExamPart[];
  savedCount: number;
  marksForPart: (partId?: string) => number;
  disabled?: boolean;
  canImport: boolean;
  onImport: () => void;
  onPreview: () => void;
  /** Saves into the test; resolves to the new ids, or null when refused. */
  onSave: (items: NewQuestionInput[], replaceId?: string) => Promise<string[] | null>;
}) {
  const [mode, setMode] = useState<Mode>("manual");
  const [partId, setPartId] = useState(parts?.[0]?.id || "");
  const [marks, setMarks] = useState(() => marksForPart(parts?.[0]?.id));
  const [form, setForm] = useState(blank);
  /** The question on screen, once saved ("Save Question" keeps it for further edits). */
  const [saved, setSaved] = useState<{ id: string; no: number } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [sheet, setSheet] = useState<{ name: string; questions: SheetQuestion[]; errors: string[] } | null>(null);
  const [bank, setBank] = useState<BankQuestion[] | null>(null);
  const [bankSubject, setBankSubject] = useState("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const partKey = JSON.stringify((parts || []).map((p) => [p.id, p.marksPerQuestion]));
  useEffect(() => {
    const next = parts?.some((p) => p.id === partId) ? partId : parts?.[0]?.id || "";
    setPartId(next);
    setMarks(marksForPart(next || undefined));
    // Only when the structure itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partKey]);

  useEffect(() => {
    if (mode !== "bank" || bank) return;
    listBankQuestions()
      .then(setBank)
      .catch((e) => {
        toast.error(e?.message || "Could not load the question bank.");
        setBank([]);
      });
  }, [mode, bank]);

  const patch = (p: Partial<ReturnType<typeof blank>>) => {
    setForm((f) => ({ ...f, ...p }));
    setDirty(true);
  };

  const rich = (action: RichAction) => {
    const el = textRef.current;
    if (!el) return;
    const next = applyRichAction(form.text, el.selectionStart, el.selectionEnd, action);
    patch({ text: next.value });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.start, next.end);
    });
  };

  const reset = () => {
    setForm(blank());
    setSaved(null);
    setDirty(false);
  };

  const saveCurrent = async (): Promise<boolean> => {
    const options = form.options.map((o) => o.trim());
    if (!form.text.trim() && !form.imageFile) return toast.error("Enter the question, or attach its picture."), false;
    if (parts && !partId) return toast.error("Choose the part."), false;
    // A picture question carries its own options, so letters are enough there.
    const typed = options.slice(0, 4).some(Boolean);
    const filled = typed ? options : [...(["A", "B", "C", "D"] as string[]), options[4] || "E"];
    if (filled.slice(0, 2).some((o) => !o)) return toast.error("Options A and B are required."), false;
    const kept = filled.filter(Boolean);
    const answer = filled[form.correct];
    if (!answer) return toast.error("The correct answer points to an empty option."), false;
    setBusy(true);
    try {
      const ids = await onSave(
        [
          {
            text: form.text.trim(),
            options: kept,
            correctIndex: kept.indexOf(answer),
            explanation: form.explain ? form.explanation.trim() : "",
            marks,
            imageFile: form.imageFile,
            partId: parts ? partId : undefined,
          },
        ],
        saved?.id,
      );
      if (!ids) return false;
      setSaved((s) => s || { id: ids[0], no: savedCount + 1 });
      setDirty(false);
      // Saving again changes the same question, so say which one.
      toast.success(saved ? `Question ${saved.no} updated` : "Question saved");
      return true;
    } finally {
      setBusy(false);
    }
  };

  const addNext = async () => {
    if (dirty && !(await saveCurrent())) return;
    reset();
    requestAnimationFrame(() => textRef.current?.focus());
  };

  const addMany = async (items: NewQuestionInput[], done: () => void) => {
    setBusy(true);
    try {
      const ids = await onSave(items);
      if (!ids) return;
      toast.success(`${ids.length} question(s) added`);
      done();
    } finally {
      setBusy(false);
    }
  };

  const bankSubjects = useMemo(() => [...new Set((bank || []).map((q) => q.subject).filter(Boolean))], [bank]);
  const bankShown = (bank || []).filter((q) => bankSubject === "all" || q.subject === bankSubject);

  const marksSelect = (
    <select aria-label="Marks per Question" className={kaInput} value={marks} onChange={(e) => setMarks(Number(e.target.value))}>
      {(QUESTION_MARK_OPTIONS.includes(marks as 1) ? [...QUESTION_MARK_OPTIONS] : [marks, ...QUESTION_MARK_OPTIONS]).map((m) => (
        <option key={m} value={m}>
          {formatMarksLabel(m)}
        </option>
      ))}
    </select>
  );

  return (
    <KaPanel title="Add Questions" tone="tint">
      <div className="mb-3 grid grid-cols-3 gap-2">
        {(
          [
            ["manual", "Add Manually", PenLine],
            ["excel", "Excel Upload", FileSpreadsheet],
            ["bank", "From Question Bank", Database],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            aria-pressed={mode === key}
            onClick={() => setMode(key)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[12px] font-bold transition",
              mode === key ? "bg-ka-purple text-white" : "bg-ka-lav text-ka-ink hover:bg-[#E4DCFF]",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </button>
        ))}
      </div>

      <div className="mb-3 grid gap-3 sm:grid-cols-[1fr_150px]">
        {parts ? (
          <KaField label="Add to Part" required>
            <select
              className={kaInput}
              value={partId}
              onChange={(e) => {
                setPartId(e.target.value);
                setMarks(marksForPart(e.target.value));
                if (saved) setDirty(true);
              }}
            >
              {[...parts]
                .sort((a, b) => a.order - b.order)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {formatPartLabel(p)}
                  </option>
                ))}
            </select>
          </KaField>
        ) : (
          <div />
        )}
        <KaField label="Marks per Question" required>
          {marksSelect}
        </KaField>
      </div>

      {mode === "manual" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[#E6E2F6] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] font-extrabold text-ka-ink">
                Q. No. {saved?.no ?? savedCount + 1}
                {saved ? <span className="ml-2 text-[11px] font-bold text-emerald-700">Saved · use “Add Next Question” for a new one</span> : null}
              </p>
              <label className="flex items-center gap-2 text-[12px] font-bold">
                Question Type<span className="text-red-600">*</span>
                <select className={cn(kaInput, "w-48")} value="mcq" onChange={() => {}}>
                  <option value="mcq">MCQ (Single Correct)</option>
                </select>
              </label>
            </div>
            <div className="overflow-hidden rounded-lg border border-[#DDD8F3]">
              <div className="flex items-start">
                <textarea
                  ref={textRef}
                  aria-label="Question"
                  className="min-h-16 w-full resize-y px-3 py-2 text-[13px] outline-none"
                  placeholder="Enter question here..."
                  value={form.text}
                  onChange={(e) => patch({ text: e.target.value })}
                  onPaste={(e) => {
                    const image = Array.from(e.clipboardData.items).find((i) => i.type.startsWith("image/"))?.getAsFile();
                    if (!image) return;
                    e.preventDefault();
                    patch({ imageFile: image });
                  }}
                />
                <label className="cursor-pointer p-2 text-slate-500 hover:text-ka-purple" title="Attach a picture (or paste it)">
                  <ImagePlus className="h-4 w-4" />
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => patch({ imageFile: e.target.files?.[0] || null })} />
                </label>
              </div>
              <div className="flex flex-wrap gap-1 border-t border-[#EEEAFB] bg-[#FAF9FF] px-2 py-1">
                {RICH.map((r) => (
                  <button key={r.action} type="button" title={r.title} aria-label={r.title} className="min-w-7 rounded px-1.5 py-0.5 text-[13px] hover:bg-ka-lav" onClick={() => rich(r.action)}>
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            {form.imageFile && (
              <p className="mt-1 flex items-center gap-2 text-xs font-semibold text-green-700">
                Picture attached: {form.imageFile.name || "pasted image"}
                <button type="button" aria-label="Remove picture" className="text-red-600" onClick={() => patch({ imageFile: null })}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </p>
            )}
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {form.options.map((value, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg bg-ka-lav text-sm font-extrabold">{OPTION_LETTERS[i]}</span>
                  <input
                    aria-label={`Option ${OPTION_LETTERS[i]}`}
                    className={kaInput}
                    value={value}
                    placeholder={`Enter option ${OPTION_LETTERS[i]}`}
                    onChange={(e) => patch({ options: form.options.map((o, j) => (j === i ? e.target.value : o)) })}
                  />
                </div>
              ))}
            </div>
            <label className="mt-2 flex items-center gap-2 text-[12px] font-bold">
              Correct Answer<span className="text-red-600">*</span>
              <select className={cn(kaInput, "w-20")} value={form.correct} onChange={(e) => patch({ correct: Number(e.target.value) })}>
                {OPTION_LETTERS.map((l, i) => (
                  <option key={l} value={i}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-2 flex items-center gap-2 text-[12px] font-semibold">
              <input type="checkbox" className="h-4 w-4 accent-[#4C1DB5]" checked={form.explain} onChange={(e) => patch({ explain: e.target.checked })} />
              Add Explanation (Optional)
            </label>
            {form.explain && (
              <textarea aria-label="Explanation" className={cn(kaInput, "mt-1 h-16 py-2")} value={form.explanation} onChange={(e) => patch({ explanation: e.target.value })} placeholder="Shown on the response sheet after answers are released." />
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <KaButton icon={busy ? Loader2 : Save} disabled={busy || disabled || !dirty} onClick={() => void saveCurrent()}>
              Save Question
            </KaButton>
            <KaButton variant="outline" icon={Import} disabled={!canImport || disabled} title={canImport ? undefined : "Import is available for draft tests"} onClick={onImport}>
              Import Questions
            </KaButton>
            <KaButton variant="outline" icon={Eye} disabled={savedCount === 0} onClick={onPreview}>
              Preview Questions
            </KaButton>
          </div>
          <div className="flex justify-end gap-2">
            <KaButton variant="soft" onClick={reset}>
              Clear
            </KaButton>
            <KaButton disabled={busy || disabled} onClick={() => void addNext()}>
              Add Next Question <ArrowRight className="h-4 w-4" />
            </KaButton>
          </div>
        </div>
      )}

      {mode === "excel" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-ka-purple px-4 py-2 text-[13px] font-semibold text-white">
              <FileSpreadsheet className="h-4 w-4" /> Choose Excel file
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.currentTarget.value = "";
                  if (!file) return;
                  readQuestionSheet(file)
                    .then((r) => setSheet({ name: file.name, ...r }))
                    .catch(() => toast.error("Could not read that file."));
                }}
              />
            </label>
            <KaButton variant="outline" icon={Download} onClick={downloadQuestionTemplate}>
              Download Template
            </KaButton>
          </div>
          {sheet && (
            <>
              <p className="text-[13px] font-semibold text-ka-ink">
                {sheet.name}: {sheet.questions.length} question(s) ready
              </p>
              {sheet.errors.length > 0 && (
                <ul className="max-h-28 overflow-auto rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {sheet.errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              )}
              <ol className="max-h-56 list-decimal overflow-auto rounded-lg border border-[#E6E2F6] py-2 pl-8 pr-3 text-xs">
                {sheet.questions.map((q, i) => (
                  <li key={i} className="py-0.5">
                    {plainText(q.text)}
                  </li>
                ))}
              </ol>
              <KaButton
                className="w-full"
                disabled={busy || disabled || sheet.questions.length === 0}
                icon={busy ? Loader2 : Save}
                onClick={() =>
                  void addMany(
                    sheet.questions.map((q) => ({
                      text: q.text,
                      options: q.options,
                      correctIndex: q.correctIndex,
                      explanation: q.explanation,
                      marks: q.marks || marks,
                      partId: parts ? partId : undefined,
                    })),
                    () => setSheet(null),
                  )
                }
              >
                Add {sheet.questions.length} question(s) to the test
              </KaButton>
            </>
          )}
        </div>
      )}

      {mode === "bank" && (
        <div className="space-y-3">
          <select aria-label="Bank subject" className={kaInput} value={bankSubject} onChange={(e) => setBankSubject(e.target.value)}>
            <option value="all">All subjects</option>
            {bankSubjects.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {bank === null ? (
            <p className="py-4 text-center text-sm text-slate-500">Loading…</p>
          ) : bankShown.length === 0 ? (
            <KaEmpty icon={Database} title="No question in the bank">
              Add questions under CBT Test → Question Bank.
            </KaEmpty>
          ) : (
            <ul className="max-h-72 space-y-1 overflow-auto">
              {bankShown.map((q) => (
                <li key={q.id}>
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#E6E2F6] p-2 text-xs">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-[#4C1DB5]"
                      checked={picked.has(q.id)}
                      onChange={() =>
                        setPicked((prev) => {
                          const next = new Set(prev);
                          if (next.has(q.id)) next.delete(q.id);
                          else next.add(q.id);
                          return next;
                        })
                      }
                    />
                    <span className="flex-1">
                      <span className="block font-semibold text-ka-ink">{plainText(q.text) || "(picture question)"}</span>
                      <span className="text-slate-500">
                        {q.subject}
                        {q.topic ? ` · ${q.topic}` : ""}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <KaButton
            className="w-full"
            disabled={busy || disabled || picked.size === 0}
            icon={busy ? Loader2 : Save}
            onClick={() =>
              void addMany(
                (bank || [])
                  .filter((q) => picked.has(q.id))
                  .map((q) => ({
                    text: q.text,
                    options: q.options,
                    correctIndex: q.correctIndex,
                    explanation: q.explanation || "",
                    marks,
                    imageUrl: q.imageUrl,
                    partId: parts ? partId : undefined,
                  })),
                () => setPicked(new Set()),
              )
            }
          >
            Add {picked.size || ""} selected to the test
          </KaButton>
        </div>
      )}
    </KaPanel>
  );
}

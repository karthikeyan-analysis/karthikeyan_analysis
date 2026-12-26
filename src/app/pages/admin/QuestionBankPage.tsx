import { useEffect, useMemo, useRef, useState } from "react";
import QuestionText from "../../components/exams/QuestionText";
import { toast } from "sonner";
import { BookOpenCheck, Download, FileSpreadsheet, Pencil, Plus, Save, Search, Trash2 } from "lucide-react";
import { useData } from "../../context/DataContext";
import { KaButton, KaEmpty, KaField, KaPanel, kaInput } from "../../components/ka/ui";
import {
  deleteBankQuestion,
  downloadQuestionTemplate,
  listBankQuestions,
  readQuestionSheet,
  saveBankQuestions,
  type BankQuestion,
} from "../../features/exams/questionBankApi";
import { NOT_KNOWN_OPTION, OPTION_LETTERS } from "../../features/exams/questionRows";
import { QUESTION_MARK_OPTIONS, formatMarksLabel } from "../../features/exams/examMarks";
import { subjectOptions } from "../../features/classContent/subjects";
import { cn } from "../../components/ui/utils";

const emptyForm = (subject = "Statistics", topic = "") => ({
  id: "",
  createdAt: "",
  subject,
  topic,
  text: "",
  imageUrl: "",
  options: ["", "", "", "", NOT_KNOWN_OPTION],
  correctIndex: 0,
  explanation: "",
  marks: 1,
});

export default function QuestionBankPage() {
  const { batches } = useData();
  const [rows, setRows] = useState<BankQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(() => emptyForm());
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = () =>
    listBankQuestions()
      .then(setRows)
      .catch((e) => toast.error(e?.message || "Could not load the question bank."))
      .finally(() => setLoading(false));
  useEffect(() => {
    void load();
  }, []);

  const subjects = useMemo(
    () => [...new Set([...subjectOptions(batches), ...rows.map((r) => r.subject).filter(Boolean)])],
    [batches, rows],
  );
  const needle = search.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (subjectFilter === "all" || r.subject === subjectFilter) &&
      (!needle || r.text.toLowerCase().includes(needle) || r.topic.toLowerCase().includes(needle)),
  );

  const save = async () => {
    const options = form.options.map((o) => o.trim());
    if (!form.text.trim() && !form.imageUrl) return toast.error("Enter the question.");
    if (options.slice(0, 2).some((o) => !o)) return toast.error("Options A and B are required.");
    const kept = options.filter(Boolean);
    const answer = options[form.correctIndex];
    if (!answer) return toast.error("The correct answer points to an empty option.");
    setBusy(true);
    try {
      await saveBankQuestions([
        {
          ...(form.id ? { id: form.id, createdAt: form.createdAt } : {}),
          subject: form.subject,
          topic: form.topic.trim(),
          text: form.text.trim(),
          imageUrl: form.imageUrl || undefined,
          options: kept,
          correctIndex: kept.indexOf(answer),
          explanation: form.explanation.trim(),
          marks: form.marks,
        },
      ]);
      toast.success(form.id ? "Question updated" : "Question added to the bank");
      setForm(emptyForm(form.subject, form.topic));
      await load();
    } catch (e: any) {
      toast.error(e?.message || "Could not save the question.");
    } finally {
      setBusy(false);
    }
  };

  const importSheet = async (file: File) => {
    setBusy(true);
    try {
      const { questions, errors } = await readQuestionSheet(file);
      if (errors.length) toast.error(`${errors.length} row(s) skipped. ${errors.slice(0, 3).join(" ")}`, { duration: 12000 });
      if (questions.length) {
        await saveBankQuestions(
          questions.map((q) => ({ ...q, subject: q.subject || form.subject, marks: q.marks || 1 })),
        );
        toast.success(`${questions.length} question(s) added to the bank`);
        await load();
      }
    } catch (e: any) {
      toast.error(e?.message || "Could not read that file.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (q: BankQuestion) => {
    if (!window.confirm("Delete this question from the bank? Tests that already use it are not changed.")) return;
    try {
      await deleteBankQuestion(q.id);
      setRows((prev) => prev.filter((r) => r.id !== q.id));
      if (form.id === q.id) setForm(emptyForm(form.subject));
    } catch (e: any) {
      toast.error(e?.message || "Could not delete.");
    }
  };

  const edit = (q: BankQuestion) => {
    const options = [...q.options];
    while (options.length < 5) options.splice(options.length - (options[options.length - 1] === NOT_KNOWN_OPTION ? 1 : 0), 0, "");
    const answer = q.correctIndex == null ? "" : q.options[q.correctIndex];
    setForm({
      id: q.id,
      createdAt: q.createdAt,
      subject: q.subject,
      topic: q.topic,
      text: q.text,
      imageUrl: q.imageUrl || "",
      options,
      correctIndex: Math.max(0, options.indexOf(answer)),
      explanation: q.explanation || "",
      marks: q.marks,
    });
  };

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[1fr_420px]">
      <KaPanel
        title={`Question Bank (${rows.length})`}
        icon={BookOpenCheck}
        tone="tint"
        action={
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInput}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.currentTarget.value = "";
                if (file) void importSheet(file);
              }}
            />
            <KaButton size="sm" variant="outline" icon={Download} onClick={downloadQuestionTemplate}>
              Template
            </KaButton>
            <KaButton size="sm" variant="blue" icon={FileSpreadsheet} disabled={busy} onClick={() => fileInput.current?.click()}>
              Excel Upload
            </KaButton>
          </div>
        }
      >
        <div className="mb-3 flex flex-wrap gap-3">
          <select aria-label="Subject" className={cn(kaInput, "w-44")} value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)}>
            <option value="all">All subjects</option>
            {subjects.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <div className="relative min-w-52 flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input className={cn(kaInput, "pl-9")} placeholder="Search question or topic..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
        {loading ? (
          <p className="py-8 text-center text-sm text-slate-500">Loading…</p>
        ) : shown.length === 0 ? (
          <KaEmpty icon={BookOpenCheck} title={rows.length ? "No question matches" : "The bank is empty"}>
            Add a question with the form, or upload an Excel sheet.
          </KaEmpty>
        ) : (
          <ul className="space-y-2">
            {shown.slice(0, 200).map((q) => (
              <li key={q.id} className="rounded-xl border border-[#E6E2F6] p-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-wrap text-sm font-semibold text-ka-ink">{q.text ? <QuestionText text={q.text} /> : "(picture question)"}</p>
                    {q.imageUrl && <img src={q.imageUrl} alt="" className="mt-1 max-h-32 rounded-lg border" />}
                    <p className="mt-1 text-[11px] font-semibold text-slate-500">
                      {q.subject}
                      {q.topic ? ` · ${q.topic}` : ""} · {formatMarksLabel(q.marks)} mark(s)
                      {q.correctIndex != null ? ` · Answer ${OPTION_LETTERS[q.correctIndex] || ""}` : " · No answer set"}
                    </p>
                  </div>
                  <button type="button" aria-label="Edit question" className="rounded p-1.5 hover:bg-ka-lav" onClick={() => edit(q)}>
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button type="button" aria-label="Delete question" className="rounded p-1.5 text-red-600 hover:bg-red-50" onClick={() => void remove(q)}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
            {shown.length > 200 && <li className="text-center text-xs text-slate-500">Showing 200 of {shown.length}. Search to narrow the list.</li>}
          </ul>
        )}
      </KaPanel>

      <KaPanel tone="navy" title={form.id ? "Edit Question" : "Add Question"} icon={Plus}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <KaField label="Subject" required>
              <select className={kaInput} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}>
                {subjects.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </KaField>
            <KaField label="Topic">
              <input className={kaInput} value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
            </KaField>
          </div>
          <KaField label="Question" required>
            <textarea className={cn(kaInput, "h-24 py-2")} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} placeholder="Enter question here..." />
          </KaField>
          {form.options.map((value, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ka-lav text-sm font-extrabold">{OPTION_LETTERS[i]}</span>
              <input
                aria-label={`Option ${OPTION_LETTERS[i]}`}
                className={kaInput}
                value={value}
                placeholder={`Enter option ${OPTION_LETTERS[i]}`}
                onChange={(e) => setForm({ ...form, options: form.options.map((o, j) => (j === i ? e.target.value : o)) })}
              />
            </div>
          ))}
          <div className="grid grid-cols-2 gap-3">
            <KaField label="Correct Answer" required>
              <select className={kaInput} value={form.correctIndex} onChange={(e) => setForm({ ...form, correctIndex: Number(e.target.value) })}>
                {OPTION_LETTERS.map((l, i) => (
                  <option key={l} value={i}>
                    {l}
                  </option>
                ))}
              </select>
            </KaField>
            <KaField label="Marks" required>
              <select className={kaInput} value={form.marks} onChange={(e) => setForm({ ...form, marks: Number(e.target.value) })}>
                {QUESTION_MARK_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {formatMarksLabel(m)}
                  </option>
                ))}
              </select>
            </KaField>
          </div>
          <KaField label="Explanation (Optional)">
            <textarea className={cn(kaInput, "h-16 py-2")} value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} />
          </KaField>
          <div className="grid grid-cols-2 gap-3">
            <KaButton variant="soft" onClick={() => setForm(emptyForm(form.subject))}>
              Clear
            </KaButton>
            <KaButton icon={Save} disabled={busy} onClick={() => void save()}>
              Save Question
            </KaButton>
          </div>
        </div>
      </KaPanel>
    </div>
  );
}

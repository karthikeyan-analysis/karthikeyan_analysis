import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, HelpCircle, Info, Layers, LayoutGrid, Plus, Save, Trash2, Trophy } from "lucide-react";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { cn } from "../ui/utils";
import { QUESTION_MARK_OPTIONS, formatMarksLabel } from "../../features/exams/examMarks";
import { updateExamTest } from "../../features/exams/examApi";
import type { ExamPart, ExamTest } from "../../features/exams/types";
import { structureTotals } from "../../features/exams/structureUtils";

type Mode = "single" | "multi";

interface PartDraft {
  id: string;
  label: string;
  subject: string;
  targetQuestions: number;
  marksPerQuestion: number;
}

function makePartId() {
  return `part_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function toDrafts(parts: ExamPart[] | undefined): PartDraft[] {
  return (parts || []).map((p) => ({
    id: p.id,
    label: p.label,
    subject: p.subject || "",
    targetQuestions: p.targetQuestions ?? p.totalQuestions ?? 0,
    marksPerQuestion: p.marksPerQuestion ?? 1,
  }));
}

/**
 * Step 2 "Test Structure": single block or multiple parts, each with a planned
 * question count and marks per question, plus live part-wise progress.
 */
export default function TestStructurePanel({
  test,
  addedByPart,
  totalAdded,
  disabled,
  onSaved,
}: {
  test: ExamTest;
  /** Questions currently in the editor, keyed by part id. */
  addedByPart: Record<string, number>;
  totalAdded: number;
  disabled?: boolean;
  onSaved: (updates: Partial<ExamTest>) => void;
}) {
  const savedMode: Mode = test.partsMode === "multi" && test.parts?.length ? "multi" : "single";
  const [mode, setMode] = useState<Mode>(savedMode);
  const [parts, setParts] = useState<PartDraft[]>(() => toDrafts(test.parts));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Re-sync when the saved test changes (e.g. after reload).
  const savedKey = JSON.stringify([test.partsMode, test.parts]);
  useEffect(() => {
    setMode(savedMode);
    setParts(toDrafts(test.parts));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);

  const dirty = useMemo(
    () => mode !== savedMode || (mode === "multi" && JSON.stringify(parts) !== JSON.stringify(toDrafts(test.parts))),
    [mode, savedMode, parts, test.parts],
  );

  const totals = structureTotals(parts);

  const chooseMode = (next: Mode) => {
    setMode(next);
    if (next === "multi" && parts.length === 0) {
      setParts([
        { id: makePartId(), label: "Part A", subject: "", targetQuestions: 0, marksPerQuestion: test.defaultMarksPerQuestion ?? 1 },
        { id: makePartId(), label: "Part B", subject: "", targetQuestions: 0, marksPerQuestion: test.defaultMarksPerQuestion ?? 1 },
      ]);
    }
  };

  const update = (id: string, patch: Partial<PartDraft>) =>
    setParts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const move = (index: number, dir: -1 | 1) =>
    setParts((prev) => {
      const j = index + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[j]] = [next[j]!, next[index]!];
      return next;
    });

  const addPart = () =>
    setParts((prev) => [
      ...prev,
      {
        id: makePartId(),
        label: `Part ${String.fromCharCode(65 + prev.length)}`,
        subject: "",
        targetQuestions: 0,
        marksPerQuestion: test.defaultMarksPerQuestion ?? 1,
      },
    ]);

  const removePart = (id: string) => {
    if ((addedByPart[id] || 0) > 0) {
      alert("This part still has questions. Move or delete them first.");
      return;
    }
    setParts((prev) => prev.filter((p) => p.id !== id));
  };

  const save = async () => {
    setError("");
    if (mode === "multi") {
      if (parts.length < 2) return setError("Add at least two parts, or choose Single Block.");
      if (parts.some((p) => !p.label.trim())) return setError("Every part needs a name.");
      if (parts.some((p) => !(p.targetQuestions >= 1))) return setError("Every part needs at least 1 question.");
    } else if (test.partsMode === "multi" && totalAdded > 0) {
      if (!window.confirm("Switching to a single block removes the part grouping. Your questions are kept. Continue?")) return;
    }
    setSaving(true);
    try {
      const updates: Partial<ExamTest> =
        mode === "multi"
          ? {
              partsMode: "multi",
              parts: parts.map((p, i) => ({
                id: p.id,
                order: i + 1,
                label: p.label.trim(),
                ...(p.subject.trim() ? { subject: p.subject.trim() } : {}),
                targetQuestions: p.targetQuestions,
                marksPerQuestion: p.marksPerQuestion,
                totalQuestions: addedByPart[p.id] || 0,
                totalMarks: (addedByPart[p.id] || 0) * p.marksPerQuestion,
              })),
            }
          : { partsMode: "single", parts: [] };
      await updateExamTest(test.id, updates);
      onSaved(updates);
    } catch (e) {
      console.error(e);
      setError("Could not save the structure. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="overflow-hidden rounded-2xl border-[#E6E2F6] shadow-sm">
      <CardHeader className="bg-ka-lav py-3">
        <CardTitle className="flex items-center gap-2 text-[15px] font-bold text-ka-ink">Test Structure</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 pt-4">
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ["single", "Single Block", "All questions in one section (e.g., 100 questions)", Layers],
              ["multi", "Multi Block (Parts)", "Split into multiple parts / sections (e.g., Part A, B, C)", LayoutGrid],
            ] as const
          ).map(([value, title, desc, Icon]) => (
            <button
              key={value}
              type="button"
              disabled={disabled}
              aria-pressed={mode === value}
              onClick={() => chooseMode(value)}
              className={cn(
                "flex items-center gap-3 rounded-xl border p-3 text-left transition",
                mode === value ? "border-ka-purple bg-ka-lav ring-1 ring-ka-purple/40" : "border-[#E6E2F6] bg-white hover:bg-[#F8F7FD]",
              )}
            >
              <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2", mode === value ? "border-ka-purple" : "border-slate-300")}>
                {mode === value && <span className="h-2 w-2 rounded-full bg-ka-purple" />}
              </span>
              <Icon className="h-8 w-8 shrink-0 text-ka-purple" />
              <span>
                <span className="block text-[13px] font-extrabold text-ka-ink">{title}</span>
                <span className="text-[11px] text-slate-600">{desc}</span>
              </span>
            </button>
          ))}
        </div>

        {mode === "multi" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-extrabold text-ka-ink">Part / Block Configuration</div>
              <Button type="button" size="sm" className="bg-ka-purple hover:bg-ka-violet" onClick={addPart} disabled={disabled}>
                <Plus className="mr-1 h-4 w-4" /> Add Part
              </Button>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-2 py-2 text-left">#</th>
                    <th className="px-2 py-2 text-left">Part / Block Name *</th>
                    <th className="px-2 py-2 text-left">Subject</th>
                    <th className="px-2 py-2 text-left">Questions *</th>
                    <th className="px-2 py-2 text-left">Marks / Q *</th>
                    <th className="px-2 py-2 text-right">Total Marks</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {parts.map((p, i) => (
                    <tr key={p.id} className="border-t border-slate-100">
                      <td className="px-2 py-2 font-semibold text-indigo-700">{String.fromCharCode(65 + i)}</td>
                      <td className="px-2 py-2">
                        <Input className="min-w-[120px]" value={p.label} onChange={(e) => update(p.id, { label: e.target.value })} disabled={disabled} />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          value={p.subject}
                          onChange={(e) => update(p.id, { subject: e.target.value })}
                          className="min-w-[84px]"
                          placeholder="optional"
                          disabled={disabled}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          type="number"
                          min={1}
                          className="w-16"
                          value={p.targetQuestions || ""}
                          onChange={(e) => update(p.id, { targetQuestions: Math.max(0, parseInt(e.target.value || "0", 10) || 0) })}
                          disabled={disabled}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <select
                          className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm"
                          value={p.marksPerQuestion}
                          onChange={(e) => update(p.id, { marksPerQuestion: parseFloat(e.target.value) })}
                          disabled={disabled}
                        >
                          {QUESTION_MARK_OPTIONS.map((m) => (
                            <option key={m} value={m}>
                              {formatMarksLabel(m)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2 text-right font-semibold">
                        {formatMarksLabel(p.targetQuestions * p.marksPerQuestion)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-right">
                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={disabled || i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={disabled || i === parts.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-red-600 hover:bg-red-50" disabled={disabled} onClick={() => removePart(p.id)} aria-label="Remove part">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              {(
                [
                  [Layers, "Total Parts", totals.parts, "bg-[#EAF9EF] text-[#15803D]"],
                  [HelpCircle, "Total Questions", totals.questions, "bg-ka-lav text-ka-purple"],
                  [Trophy, "Total Marks", formatMarksLabel(totals.marks), "bg-[#FFF6E5] text-[#B45309]"],
                ] as const
              ).map(([Icon, label, value, cls]) => (
                <span key={label} className={cn("flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 font-bold", cls)}>
                  <Icon className="h-4 w-4 shrink-0" /> {label} : {value}
                </span>
              ))}
            </div>
            <p className="flex items-start gap-2 rounded-lg bg-[#EAF2FF] px-3 py-2 text-xs text-[#1D4ED8]">
              <Info className="h-4 w-4 shrink-0" />
              You can add, remove or reorder parts. Total questions and marks will be calculated automatically.
            </p>
          </div>
        )}

        {error && <p className="text-sm text-red-700">{error}</p>}

        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            {mode === "single" ? `${totalAdded} question${totalAdded === 1 ? "" : "s"} added` : ""}
          </span>
          <Button
            type="button"
            className="bg-indigo-600 hover:bg-indigo-700"
            onClick={() => void save()}
            disabled={disabled || saving || !dirty}
          >
            <Save className="mr-2 h-4 w-4" />
            {saving ? "Saving…" : dirty ? "Save Structure" : "Structure saved"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Layers, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { cn } from "../ui/utils";
import { QUESTION_MARK_OPTIONS, formatMarksLabel } from "../../features/exams/examMarks";
import { updateExamTest } from "../../features/exams/examApi";
import type { ExamPart, ExamTest } from "../../features/exams/types";
import { partProgress, structureTotals } from "../../features/exams/structureUtils";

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
    <Card className="border-indigo-100">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Layers className="h-4 w-4 text-indigo-600" /> Test Structure
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 md:grid-cols-2">
          {(
            [
              ["single", "Single Block", "All questions in one section (e.g., 100 questions)"],
              ["multi", "Multi Block (Parts)", "Split into multiple parts / sections (e.g., Part A, B, C)"],
            ] as const
          ).map(([value, title, desc]) => (
            <button
              key={value}
              type="button"
              disabled={disabled}
              onClick={() => chooseMode(value)}
              className={cn(
                "rounded-xl border p-3 text-left text-sm transition",
                mode === value
                  ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-300"
                  : "border-slate-200 bg-white hover:bg-slate-50",
              )}
            >
              <span className="block font-semibold text-slate-900">{title}</span>
              <span className="text-xs text-slate-500">{desc}</span>
            </button>
          ))}
        </div>

        {mode === "multi" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-slate-800">Part / Block Configuration</div>
              <Button type="button" size="sm" variant="outline" onClick={addPart} disabled={disabled}>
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
                        <Input value={p.label} onChange={(e) => update(p.id, { label: e.target.value })} disabled={disabled} />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          value={p.subject}
                          onChange={(e) => update(p.id, { subject: e.target.value })}
                          placeholder="optional"
                          disabled={disabled}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          type="number"
                          min={1}
                          className="w-20"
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

            <div className="flex flex-wrap gap-2 text-sm">
              <span className="rounded-lg bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800">Total Parts : {totals.parts}</span>
              <span className="rounded-lg bg-indigo-50 px-3 py-1.5 font-semibold text-indigo-800">Total Questions : {totals.questions}</span>
              <span className="rounded-lg bg-amber-50 px-3 py-1.5 font-semibold text-amber-800">Total Marks : {formatMarksLabel(totals.marks)}</span>
            </div>
            <p className="text-xs text-slate-500">
              You can add, remove or reorder parts. Totals are calculated automatically. New questions in a part start with that part's marks.
            </p>

            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <div className="text-sm font-semibold text-slate-800">Questions Added – Part Wise</div>
              {parts.map((p) => {
                const added = addedByPart[p.id] || 0;
                const status = partProgress(added, p.targetQuestions);
                const pct = p.targetQuestions > 0 ? Math.min(100, Math.round((added / p.targetQuestions) * 100)) : 0;
                return (
                  <div key={p.id} className="grid grid-cols-[1fr_2fr_auto] items-center gap-3 text-sm">
                    <span className="truncate text-slate-700">{p.label}</span>
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={cn("h-full rounded-full", status === "completed" ? "bg-emerald-500" : status === "over" ? "bg-amber-500" : "bg-indigo-500")}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-14 text-right text-xs text-slate-600">
                        {added} / {p.targetQuestions}
                      </span>
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-semibold",
                        status === "completed" && "bg-emerald-100 text-emerald-800",
                        status === "over" && "bg-amber-100 text-amber-800",
                        status === "pending" && "bg-slate-100 text-slate-600",
                      )}
                    >
                      {status === "completed" ? "✓ Completed" : status === "over" ? `Over by ${added - p.targetQuestions}` : `${p.targetQuestions - added} to go`}
                    </span>
                  </div>
                );
              })}
            </div>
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

import { useEffect, useMemo, useState } from "react";
import QuestionText from "./QuestionText";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { cn } from "../ui/utils";
import {
  importQuestions,
  listExamTestsForAdmin,
  listPrivateQuestions,
  listPublicQuestions,
  type ImportQuestionsResult,
} from "../../features/exams/examApi";
import { formatMarksLabel } from "../../features/exams/examMarks";
import { formatPartLabel } from "../../features/exams/examScoring";
import { questionOriginKey } from "../../features/exams/questionImport";
import type { ExamQuestionPublic, ExamTest } from "../../features/exams/types";

type SourceQuestions =
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "ready";
      questions: ExamQuestionPublic[];
      correctIndexById: Map<string, number>;
    };

type Selection = { testId: string; questionId: string; originKey: string };

type ImportQuestionsDialogProps = {
  targetTest: ExamTest;
  existingQuestions: ExamQuestionPublic[];
  onClose: () => void;
  onImported: (result: ImportQuestionsResult) => void;
};

/** Everything a test can be searched by: name, subject and part (topic) names. */
function searchText(test: ExamTest) {
  return [
    test.title,
    test.subject,
    ...Object.values(test.subjectByBatchId || {}),
    ...(test.parts || []).flatMap((p) => [p.label, p.subject]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** Mount only while open, so every opening starts with a fresh selection. */
export function ImportQuestionsDialog({
  targetTest,
  existingQuestions,
  onClose,
  onImported,
}: ImportQuestionsDialogProps) {
  const [tests, setTests] = useState<ExamTest[] | null>(null);
  const [testsFailed, setTestsFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [sources, setSources] = useState<Record<string, SourceQuestions>>({});
  /** Keyed by `testId/questionId`. */
  const [selected, setSelected] = useState<Record<string, Selection>>({});
  const parts =
    targetTest.partsMode === "multi" && targetTest.parts?.length
      ? [...targetTest.parts].sort((a, b) => a.order - b.order)
      : null;
  const [partId, setPartId] = useState(parts?.[0]?.id || "");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    listExamTestsForAdmin()
      .then((list) => {
        if (!cancelled) setTests(list.filter((t) => t.id !== targetTest.id));
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) setTestsFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [targetTest.id]);

  const existingKeys = useMemo(
    () => new Set(existingQuestions.map((q) => questionOriginKey(targetTest.id, q))),
    [existingQuestions, targetTest.id],
  );

  /** originKey -> selection key, so two copies of one question can't both be picked. */
  const selectedOrigins = useMemo(
    () => new Map(Object.entries(selected).map(([key, s]) => [s.originKey, key])),
    [selected],
  );

  const filteredTests = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return tests || [];
    return (tests || []).filter((t) => searchText(t).includes(term));
  }, [search, tests]);

  const selectedCount = Object.keys(selected).length;

  const loadSource = async (testId: string) => {
    setSources((prev) => ({ ...prev, [testId]: { status: "loading" } }));
    try {
      const [questions, keys] = await Promise.all([
        listPublicQuestions(testId),
        listPrivateQuestions(testId),
      ]);
      setSources((prev) => ({
        ...prev,
        [testId]: {
          status: "ready",
          questions,
          correctIndexById: new Map(keys.map((k) => [k.id, k.correctIndex])),
        },
      }));
    } catch (e) {
      console.error(e);
      setSources((prev) => ({ ...prev, [testId]: { status: "error" } }));
    }
  };

  const toggleExpanded = (testId: string) => {
    const open = !expanded[testId];
    setExpanded((prev) => ({ ...prev, [testId]: open }));
    if (open && (!sources[testId] || sources[testId].status === "error")) {
      void loadSource(testId);
    }
  };

  const setQuestionsSelected = (
    testId: string,
    questions: ExamQuestionPublic[],
    checked: boolean,
  ) => {
    setSelected((prev) => {
      const next = { ...prev };
      const origins = new Set(Object.values(next).map((s) => s.originKey));
      for (const q of questions) {
        const key = `${testId}/${q.id}`;
        const originKey = questionOriginKey(testId, q);
        if (!checked) {
          delete next[key];
        } else if (!next[key] && !origins.has(originKey) && !existingKeys.has(originKey)) {
          next[key] = { testId, questionId: q.id, originKey };
          origins.add(originKey);
        }
      }
      return next;
    });
  };

  const runImport = async () => {
    setImporting(true);
    setError("");
    try {
      const byTest = new Map<string, string[]>();
      for (const { testId, questionId } of Object.values(selected)) {
        byTest.set(testId, [...(byTest.get(testId) || []), questionId]);
      }
      const result = await importQuestions({
        targetTestId: targetTest.id,
        selections: [...byTest].map(([testId, questionIds]) => ({ testId, questionIds })),
        partId: parts ? partId : undefined,
      });
      onImported(result);
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "Import failed.");
      setImporting(false);
    }
  };

  const renderQuestions = (testId: string) => {
    const source = sources[testId];
    if (!source || source.status === "loading") {
      return <div className="p-3 text-sm text-slate-500">Loading questions...</div>;
    }
    if (source.status === "error") {
      return (
        <div className="flex items-center gap-3 p-3 text-sm text-rose-700">
          Could not load questions.
          <Button type="button" variant="outline" size="sm" onClick={() => void loadSource(testId)}>
            Retry
          </Button>
        </div>
      );
    }
    if (source.questions.length === 0) {
      return <div className="p-3 text-sm text-slate-500">This test has no questions.</div>;
    }

    const rows = source.questions.map((q) => {
      const key = `${testId}/${q.id}`;
      const originKey = questionOriginKey(testId, q);
      const alreadyAdded = existingKeys.has(originKey);
      const pickedElsewhere =
        !selected[key] && selectedOrigins.has(originKey) && !alreadyAdded;
      return { q, key, alreadyAdded, pickedElsewhere, checked: Boolean(selected[key]) };
    });
    const selectable = rows.filter((r) => !r.alreadyAdded && !r.pickedElsewhere);
    const checkedCount = selectable.filter((r) => r.checked).length;
    const allChecked = selectable.length > 0 && checkedCount === selectable.length;

    return (
      <div className="divide-y divide-slate-100">
        <label className="flex cursor-pointer items-center gap-3 bg-slate-50 px-3 py-2 text-sm font-medium">
          <Checkbox
            checked={allChecked ? true : checkedCount > 0 ? "indeterminate" : false}
            disabled={selectable.length === 0 || importing}
            onCheckedChange={() =>
              setQuestionsSelected(testId, selectable.map((r) => r.q), !allChecked)
            }
          />
          Select all
          <span className="text-xs font-normal text-slate-500">
            {checkedCount} of {selectable.length} available selected
          </span>
        </label>
        {rows.map(({ q, key, alreadyAdded, pickedElsewhere, checked }, index) => {
          const disabled = alreadyAdded || pickedElsewhere || importing;
          const correctIndex = source.correctIndexById.get(q.id);
          return (
            <label
              key={key}
              className={cn(
                "flex items-start gap-3 px-3 py-3",
                disabled ? "opacity-60" : "cursor-pointer hover:bg-indigo-50/40",
              )}
            >
              <Checkbox
                className="mt-0.5"
                checked={checked}
                disabled={disabled}
                onCheckedChange={(v) => setQuestionsSelected(testId, [q], v === true)}
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-700">Q{index + 1}</span>
                  <Badge variant="outline">
                    {formatMarksLabel(q.marks)} mark{q.marks === 1 ? "" : "s"}
                  </Badge>
                  {correctIndex == null ? (
                    <Badge className="bg-amber-100 text-amber-800">No answer key</Badge>
                  ) : null}
                  {alreadyAdded ? <Badge variant="secondary">Already in this test</Badge> : null}
                  {pickedElsewhere ? (
                    <Badge variant="secondary">Same question already selected</Badge>
                  ) : null}
                </div>
                {q.text ? (
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-800"><QuestionText text={q.text} /></p>
                ) : null}
                {q.imageUrl ? (
                  <img
                    src={q.imageUrl}
                    alt={`Question ${index + 1}`}
                    loading="lazy"
                    className="max-h-40 max-w-full rounded-lg border border-slate-200 object-contain"
                  />
                ) : null}
                <div className="flex flex-wrap gap-1.5">
                  {(q.options || []).map((option, i) => {
                    const letter = String.fromCharCode(65 + i);
                    return (
                      <span
                        key={i}
                        className={cn(
                          "rounded-md border px-2 py-0.5 text-xs",
                          i === correctIndex
                            ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-800"
                            : "border-slate-200 text-slate-600",
                        )}
                      >
                        {option === letter ? letter : `${letter}. ${option}`}
                        {i === correctIndex ? " ✓" : ""}
                      </span>
                    );
                  })}
                </div>
              </div>
            </label>
          );
        })}
      </div>
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !importing) onClose();
      }}
    >
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Import from Existing Tests</DialogTitle>
          <DialogDescription>
            Open one or more tests and tick the questions to copy into “{targetTest.title}”.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by test name, subject or topic"
            aria-label="Search tests"
            className="pl-9"
          />
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
          {testsFailed ? (
            <div className="text-sm text-rose-700">
              Could not load tests. Close this window and try again.
            </div>
          ) : !tests ? (
            <div className="text-sm text-slate-500">Loading tests...</div>
          ) : filteredTests.length === 0 ? (
            <div className="text-sm text-slate-500">
              {tests.length === 0 ? "There are no other tests yet." : "No tests match your search."}
            </div>
          ) : (
            filteredTests.map((t) => {
              const open = Boolean(expanded[t.id]);
              const picked = Object.values(selected).filter((s) => s.testId === t.id).length;
              return (
                <div key={t.id} className="rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => toggleExpanded(t.id)}
                    aria-expanded={open}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50"
                  >
                    {open ? (
                      <ChevronDown className="h-4 w-4 shrink-0" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">
                        {t.title}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {t.subject} • {t.totalQuestions || 0} questions •{" "}
                        {new Date(t.createdAt).toLocaleDateString()}
                      </span>
                    </span>
                    {picked > 0 ? (
                      <Badge className="bg-indigo-100 text-indigo-800">{picked} selected</Badge>
                    ) : null}
                  </button>
                  {open ? (
                    <div className="border-t border-slate-200">{renderQuestions(t.id)}</div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        {parts ? (
          <div className="flex flex-wrap items-center gap-2">
            <Label>Add to part</Label>
            <Select value={partId} onValueChange={setPartId} disabled={importing}>
              <SelectTrigger className="w-64">
                <SelectValue placeholder="Choose a part" />
              </SelectTrigger>
              <SelectContent>
                {parts.map((part) => (
                  <SelectItem key={part.id} value={part.id}>
                    {formatPartLabel(part)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {error ? <div className="text-sm text-rose-700">{error}</div> : null}

        <DialogFooter className="sm:items-center">
          <div className="mr-auto text-sm font-medium text-slate-700" aria-live="polite">
            {selectedCount} question{selectedCount === 1 ? "" : "s"} selected
          </div>
          <Button type="button" variant="outline" onClick={onClose} disabled={importing}>
            Cancel
          </Button>
          <Button
            type="button"
            className="bg-indigo-600 hover:bg-indigo-700"
            onClick={() => void runImport()}
            disabled={importing || selectedCount === 0}
          >
            {importing ? "Importing..." : `Import ${selectedCount || ""}`.trim()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

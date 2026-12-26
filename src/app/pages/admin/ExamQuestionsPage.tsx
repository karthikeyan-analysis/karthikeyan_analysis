import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Textarea } from "../../components/ui/textarea";
import { ExamQuestionImageFrame } from "../../components/exams/ExamQuestionImageFrame";
import { QuestionMarksSelect } from "../../components/exams/QuestionMarksSelect";
import { cn } from "../../components/ui/utils";
import { useNavigate, useParams } from "react-router";
import {
  deleteQuestion,
  getExamTest,
  listPrivateQuestions,
  listPublicQuestions,
  newExamQuestionId,
  saveQuestionsBatch,
  updateExamTest,
  uploadQuestionImage,
  type ImportQuestionsResult,
} from "../../features/exams/examApi";
import {
  DEFAULT_MARKS_PER_QUESTION,
  isQuestionMarkOption,
  normalizeQuestionMarks,
  type QuestionMarkOption,
} from "../../features/exams/examMarks";
import ExamWizardStepper from "../../components/exams/ExamWizardStepper";
import TestStructurePanel from "../../components/exams/TestStructurePanel";
import { formatPartLabel, recomputePartTotals } from "../../features/exams/examScoring";
import type { ExamQuestionPublic, ExamTest } from "../../features/exams/types";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select";
import { ArrowLeft, ArrowRight, HelpCircle, Layers, Plus, RefreshCw, Save, Sparkles, Trash2, Trophy, X } from "lucide-react";
import AiQuestionAssistant from "../../components/exams/AiQuestionAssistant";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../../components/ui/sheet";
import type { AiSuggestedQuestion } from "../../features/exams/aiAssistantApi";
import { ImportQuestionsDialog } from "../../components/exams/ImportQuestionsDialog";
import AddQuestionPanel, { type NewQuestionInput } from "../../components/exams/AddQuestionPanel";
import PartProgressPanel from "../../components/exams/PartProgressPanel";
import QuestionText from "../../components/exams/QuestionText";
import { KaButton, KaPanel } from "../../components/ka/ui";
import { orderAndNumber } from "../../features/exams/structureUtils";
import { useData } from "../../context/DataContext";
import { formatExamBatchLabel } from "../../features/exams/examBatchUtils";

type EditorQuestion = {
  localId: string;
  questionId?: string;
  text: string;
  options: string[];
  /** null = no answer selected yet (never auto-filled). */
  correctIndex: number | null;
  /** Optional; stored with the answer key, so it needs a correct answer. */
  explanation: string;
  marks: string;
  imageUrl: string;
  imageFile: File | null;
  imagePreviewUrl: string;
  partId?: string;
};

const DEFAULT_5_OPTIONS = ["A", "B", "C", "D", "E"];

function fromPublicQuestion(q: ExamQuestionPublic, correctIndex?: number | null, explanation?: string): EditorQuestion {
  const options = q.options?.length ? [...q.options] : [...DEFAULT_5_OPTIONS];
  return {
    localId: q.id,
    questionId: q.id,
    text: q.text || "",
    options,
    correctIndex:
      typeof correctIndex === "number" && correctIndex >= 0 && correctIndex < options.length
        ? correctIndex
        : null,
    explanation: explanation || "",
    marks: String(q.marks || 1),
    imageUrl: q.imageUrl || "",
    imageFile: null,
    imagePreviewUrl: "",
    partId: q.partId,
  };
}

function newQuestion(
  defaultMarks: QuestionMarkOption = DEFAULT_MARKS_PER_QUESTION,
  partId?: string,
): EditorQuestion {
  return {
    localId: `new-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    text: "",
    options: [...DEFAULT_5_OPTIONS],
    correctIndex: null,
    explanation: "",
    marks: String(defaultMarks),
    imageUrl: "",
    imageFile: null,
    imagePreviewUrl: "",
    partId,
  };
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

const AI_OPEN_KEY = "ai-assistant-open";
const AI_WIDTH_KEY = "ai-assistant-width";
const AI_MIN_WIDTH = 340;
const AI_MAX_WIDTH = 640;
/** Wide enough to show the assistant beside the question editor. */
const DESKTOP_QUERY = "(min-width: 1280px)";

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

/** Sizes a sticky side panel to the visible part of the viewport as the page scrolls. */
function useViewportFitHeight(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | undefined>();
  useEffect(() => {
    if (!enabled) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      // 72px = app header (64px) + a small gap; the panel never slides under it.
      const top = Math.max(el.getBoundingClientRect().top, 72);
      setHeight(Math.max(420, Math.floor(window.innerHeight - top - 12)));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    // Capture: the app scrolls inside <main>, not the window.
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [enabled]);
  return { ref, height };
}

/** Editable fields only; used to detect unsaved changes. */
function editorSnapshot(q: EditorQuestion) {
  return JSON.stringify([
    q.text,
    q.options,
    q.correctIndex,
    q.explanation,
    q.marks,
    q.imageUrl,
    q.partId || "",
    Boolean(q.imageFile),
  ]);
}

export default function ExamQuestionsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const testId = id || "";
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [savingAll, setSavingAll] = useState(false);
  const [saveProgress, setSaveProgress] = useState("");
  const [test, setTest] = useState<ExamTest | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionPublic[]>([]);
  const [editorQuestions, setEditorQuestions] = useState<EditorQuestion[]>([]);
  /** Questions whose explanation box was opened by the admin (still empty). */
  const [explanationOpen, setExplanationOpen] = useState<Set<string>>(() => new Set());
  const [savingDefaultMarks, setSavingDefaultMarks] = useState(false);
  const [savedSnapshots, setSavedSnapshots] = useState<Record<string, string>>({});
  const [importOpen, setImportOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const { batches } = useData();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [aiOpen, setAiOpen] = useState<boolean>(() => {
    const saved = localStorage.getItem(AI_OPEN_KEY);
    return saved === "1";
  });
  const [aiWidth, setAiWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem(AI_WIDTH_KEY));
    return Number.isFinite(saved) && saved > 0 ? clamp(saved, AI_MIN_WIDTH, AI_MAX_WIDTH) : 400;
  });
  const aiDock = useViewportFitHeight(aiOpen && isDesktop);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const objectUrlsRef = useRef<Set<string>>(new Set());

  const revokePreviewUrl = (url?: string) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    objectUrlsRef.current.delete(url);
  };

  const testDefaultMarks = normalizeQuestionMarks(
    test?.defaultMarksPerQuestion,
    DEFAULT_MARKS_PER_QUESTION,
  ) as QuestionMarkOption;

  const loadData = async () => {
    setLoadError("");
    const [t, qs, privateQs] = await Promise.all([
      getExamTest(testId),
      listPublicQuestions(testId),
      listPrivateQuestions(testId),
    ]);
    const keyById = new Map(privateQs.map((x) => [x.id, x.correctIndex]));
    const explanationById = new Map(privateQs.map((x) => [x.id, x.explanation || ""]));
    setTest(t);
    setQuestions(qs);
    setEditorQuestions((prev) => {
      prev.forEach((q) => revokePreviewUrl(q.imagePreviewUrl));
      return prev;
    });
    const loaded = qs.map((q) => fromPublicQuestion(q, keyById.get(q.id), explanationById.get(q.id)));
    setEditorQuestions(loaded);
    setSavedSnapshots(
      Object.fromEntries(loaded.map((q) => [q.localId, editorSnapshot(q)])),
    );
  };

  const reloadPage = async () => {
    if (!testId) return;
    setLoading(true);
    setLoadError("");
    try {
      await loadData();
    } catch (e: any) {
      console.error(e);
      setLoadError(
        e?.message || "Could not load questions from the server. Check your connection and try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!testId) return;
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setLoadError("");
      try {
        await loadData();
      } catch (e: any) {
        console.error(e);
        if (!cancelled) {
          setLoadError(
            e?.message || "Could not load questions from the server. Check your connection and try again.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testId]);

  const totals = useMemo(() => {
    return {
      totalQuestions: questions.length,
      totalMarks: questions.reduce((acc, q) => acc + (q.marks || 0), 0),
    };
  }, [questions]);

  useEffect(() => {
    if (!testId || !test) return;
    if (test.totalQuestions === totals.totalQuestions && test.totalMarks === totals.totalMarks) return;
    let cancelled = false;
    const syncTotals = async () => {
      try {
        await updateExamTest(testId, totals);
        if (cancelled) return;
        setTest((prev) => (prev ? { ...prev, ...totals } : prev));
      } catch (e) {
        console.error(e);
      }
    };
    void syncTotals();
    return () => {
      cancelled = true;
    };
  }, [test, testId, totals]);

  const updateQuestion = (localId: string, updater: (q: EditorQuestion) => EditorQuestion) => {
    setEditorQuestions((prev) => prev.map((q) => (q.localId === localId ? updater(q) : q)));
  };

  const addOption = (localId: string) => {
    updateQuestion(localId, (q) => ({
      ...q,
      options: [...q.options, ""],
    }));
  };

  const removeOption = (localId: string, optionIndex: number) => {
    updateQuestion(localId, (q) => {
      if (q.options.length <= 2) return q;
      const next = q.options.filter((_, idx) => idx !== optionIndex);
      const nextCorrect =
        q.correctIndex == null || q.correctIndex === optionIndex
          ? null
          : clamp(q.correctIndex > optionIndex ? q.correctIndex - 1 : q.correctIndex, 0, next.length - 1);
      return { ...q, options: next, correctIndex: nextCorrect };
    });
  };

  const attachImageFile = (localId: string, file: File | null) => {
    updateQuestion(localId, (q) => {
      revokePreviewUrl(q.imagePreviewUrl);
      if (!file) return { ...q, imageFile: null, imagePreviewUrl: "" };
      const previewUrl = URL.createObjectURL(file);
      objectUrlsRef.current.add(previewUrl);
      return { ...q, imageFile: file, imagePreviewUrl: previewUrl };
    });
  };

  const handlePasteImage = (localId: string, e: ClipboardEvent<HTMLElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((item) => item.type.startsWith("image/"));
    if (!imgItem) return;
    const file = imgItem.getAsFile();
    if (!file) return;
    attachImageFile(localId, file);
    e.preventDefault();
  };

  const isMultiPart = test?.partsMode === "multi" && !!test.parts?.length;

  /** A part's own marks (set in Test Structure) win over the test-wide default. */
  const marksForPart = (partId?: string) => {
    const partMarks = partId ? test?.parts?.find((p) => p.id === partId)?.marksPerQuestion : undefined;
    return (isQuestionMarkOption(partMarks ?? 0) ? partMarks : testDefaultMarks) as QuestionMarkOption;
  };

  const addQuestion = (partId?: string) => {
    setEditorQuestions((prev) => [...prev, newQuestion(marksForPart(partId), partId)]);
  };

  const setAiPanelOpen = (open: boolean) => {
    setAiOpen(open);
    localStorage.setItem(AI_OPEN_KEY, open ? "1" : "0");
  };

  const startAiResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = aiWidth;
    let latest = startWidth;
    const move = (ev: PointerEvent) => {
      latest = clamp(startWidth + ev.clientX - startX, AI_MIN_WIDTH, AI_MAX_WIDTH);
      setAiWidth(latest);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      localStorage.setItem(AI_WIDTH_KEY, String(Math.round(latest)));
    };
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  /** Adds AI-suggested questions to the editor (unsaved until Save All). */
  const addAiQuestions = useCallback(
    (items: AiSuggestedQuestion[], partId?: string): string[] => {
      const marks = marksForPart(partId);
      const created: EditorQuestion[] = items.map((item) => {
        const base = newQuestion(marks, partId);
        const options = [...item.options.slice(0, 5)];
        while (options.length < 5) options.push(DEFAULT_5_OPTIONS[options.length]);
        return {
          ...base,
          text: item.text,
          options,
          correctIndex: item.correctIndex >= 0 && item.correctIndex < options.length ? item.correctIndex : null,
        };
      });
      setEditorQuestions((prev) => [...prev, ...created]);
      return created.map((q) => q.localId);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [test, testDefaultMarks],
  );

  const focusEditorQuestion = useCallback((localId: string) => {
    const el = document.getElementById(`exam-q-${localId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-indigo-400");
    setTimeout(() => el.classList.remove("ring-2", "ring-indigo-400"), 1800);
  }, []);

  const aiContextTexts = useMemo(
    () =>
      editorQuestions
        .map((q) => q.text.trim())
        .filter(Boolean)
        .slice(-40),
    [editorQuestions],
  );

  const aiParts = useMemo(
    () =>
      test?.partsMode === "multi" && test.parts?.length
        ? test.parts.slice().sort((a, b) => a.order - b.order).map((p) => ({ id: p.id, label: formatPartLabel(p) }))
        : undefined,
    [test],
  );

  const renderAiPanel = (onClose?: () => void, onFocus: (id: string) => void = focusEditorQuestion) =>
    test ? (
      <AiQuestionAssistant
        testId={testId}
        testTitle={test.title}
        subject={test.subject}
        parts={aiParts}
        existingQuestionTexts={aiContextTexts}
        onAddQuestions={addAiQuestions}
        onFocusQuestion={onFocus}
        onClose={onClose}
      />
    ) : null;

  const addedByPart = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const q of editorQuestions) {
      if (q.partId) counts[q.partId] = (counts[q.partId] || 0) + 1;
    }
    return counts;
  }, [editorQuestions]);

  const hasUnsavedQuestions = editorQuestions.some(
    (q) => savedSnapshots[q.localId] !== editorSnapshot(q),
  );

  const goNext = () => {
    if (hasUnsavedQuestions) {
      alert("Click Save All first. You have unsaved question changes.");
      return;
    }
    navigate(`/admin/tests/${testId}/settings?step=settings`);
  };

  const setQuestionPart = (localId: string, partId: string) => {
    updateQuestion(localId, (q) => ({ ...q, partId: partId || undefined }));
  };

  /** Grouped by part (in test.parts order) for display + save order; falls back to insertion order for single-part tests. */
  const displayQuestions = useMemo(() => {
    if (!isMultiPart || !test?.parts) {
      return editorQuestions.map((q) => ({ q }));
    }
    const orderById = new Map(test.parts.map((p, i) => [p.id, i]));
    return editorQuestions
      .map((q, idx) => ({ q, idx }))
      .sort((a, b) => {
        const pa = a.q.partId != null ? (orderById.get(a.q.partId) ?? 999) : 999;
        const pb = b.q.partId != null ? (orderById.get(b.q.partId) ?? 999) : 999;
        if (pa !== pb) return pa - pb;
        return a.idx - b.idx;
      })
      .map(({ q }) => ({ q }));
  }, [editorQuestions, isMultiPart, test]);

  const groupedByPart = useMemo(() => {
    if (!isMultiPart || !test?.parts) return null;
    let pos = 0;
    return test.parts
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((part) => {
        const items = displayQuestions.filter(({ q }) => q.partId === part.id);
        const withPositions = items.map(({ q }) => ({ q, displayPos: pos++ }));
        return { part, items: withPositions };
      });
  }, [displayQuestions, isMultiPart, test]);

  const unassignedQuestions = useMemo(() => {
    if (!isMultiPart) return [];
    const validPartIds = new Set((test?.parts || []).map((p) => p.id));
    let pos = groupedByPart?.reduce((acc, g) => acc + g.items.length, 0) || 0;
    return displayQuestions
      .filter(({ q }) => !q.partId || !validPartIds.has(q.partId))
      .map(({ q }) => ({ q, displayPos: pos++ }));
  }, [displayQuestions, groupedByPart, isMultiPart, test]);

  const updateTestDefaultMarks = async (value: QuestionMarkOption) => {
    if (!testId || !test) return;
    setSavingDefaultMarks(true);
    try {
      await updateExamTest(testId, { defaultMarksPerQuestion: value });
      setTest((prev) => (prev ? { ...prev, defaultMarksPerQuestion: value } : prev));
    } catch (e) {
      console.error(e);
      alert("Could not update default marks.");
    } finally {
      setSavingDefaultMarks(false);
    }
  };

  const removeQuestion = async (localId: string) => {
    if (!confirm("Delete this question?")) return;
    const target = editorQuestions.find((q) => q.localId === localId);
    if (!target) return;
    if (target.questionId) {
      try {
        await deleteQuestion(testId, target.questionId);
        const updated = await listPublicQuestions(testId);
        setQuestions(updated);
      } catch (e) {
        console.error(e);
        alert("Delete failed.");
        return;
      }
    }
    revokePreviewUrl(target.imagePreviewUrl);
    setEditorQuestions((prev) => prev.filter((q) => q.localId !== localId));
  };

  const validateQuestion = (q: EditorQuestion, index: number) => {
    const hasText = Boolean(q.text.trim());
    const hasImage = Boolean(q.imageFile || q.imageUrl.trim());
    if (!hasText && !hasImage) {
      return `Question ${index + 1}: add question text or paste/upload a screenshot.`;
    }
    const cleaned = q.options.map((x) => x.trim()).filter(Boolean);
    if (cleaned.length < 2) return `Question ${index + 1}: at least 2 options are required.`;
    if (q.correctIndex != null && (q.correctIndex < 0 || q.correctIndex >= cleaned.length)) {
      return `Question ${index + 1}: select a valid correct option.`;
    }
    if (q.explanation.trim() && q.correctIndex == null) {
      return `Question ${index + 1}: select the correct answer before adding an explanation.`;
    }
    return "";
  };

  const saveAll = async () => {
    if (!testId) return;
    const ordered = displayQuestions.map(({ q }) => q);
    for (let i = 0; i < ordered.length; i += 1) {
      const err = validateQuestion(ordered[i], i);
      if (err) {
        alert(err);
        return;
      }
    }

    setSavingAll(true);
    setSaveProgress("");
    try {
      // Pre-assign Firestore IDs so retries never create duplicate questions.
      const assignedIdByLocalId = new Map<string, string>();
      const prepared = ordered.map((q) => {
        const qid = q.questionId || newExamQuestionId(testId);
        assignedIdByLocalId.set(q.localId, qid);
        return { ...q, questionId: qid };
      });
      setEditorQuestions((prev) =>
        prev.map((q) => {
          const qid = assignedIdByLocalId.get(q.localId);
          return qid && !q.questionId ? { ...q, questionId: qid } : q;
        }),
      );

      // Upload pending screenshots with bounded concurrency before committing to Firestore.
      const withFiles = prepared
        .map((q, idx) => ({ q, pos: idx + 1 }))
        .filter(({ q }) => Boolean(q.imageFile));
      const uploadedUrlByLocalId = new Map<string, string>();
      if (withFiles.length > 0) {
        let completed = 0;
        setSaveProgress(`Uploading image 1 of ${withFiles.length}...`);
        const CONCURRENCY = 4;
        for (let i = 0; i < withFiles.length; i += CONCURRENCY) {
          const chunk = withFiles.slice(i, i + CONCURRENCY);
          await Promise.all(
            chunk.map(async ({ q, pos }) => {
              try {
                const url = await uploadQuestionImage({
                  testId,
                  questionId: q.questionId,
                  file: q.imageFile!,
                });
                uploadedUrlByLocalId.set(q.localId, url);
                completed += 1;
                setSaveProgress(
                  `Uploading images (${completed}/${withFiles.length})...`,
                );
              } catch (err: any) {
                throw new Error(
                  `Question ${pos}: failed to upload image (${err?.message || err?.code || "upload error"})`,
                );
              }
            }),
          );
        }

        // Persist uploaded URLs into state immediately in case the final batch fails.
        setEditorQuestions((prev) =>
          prev.map((q) => {
            const uploaded = uploadedUrlByLocalId.get(q.localId);
            if (!uploaded) return q;
            revokePreviewUrl(q.imagePreviewUrl);
            return {
              ...q,
              imageUrl: uploaded,
              imageFile: null,
              imagePreviewUrl: "",
            };
          }),
        );
      }

      setSaveProgress("Saving questions...");
      const partCounters: Record<string, number> = {};
      const publicForPartCalc: ExamQuestionPublic[] = [];
      const items = prepared.map((q, i) => {
        const options = q.options.map((x) => x.trim()).filter(Boolean);
        let partQuestionNo: number | undefined;
        if (isMultiPart && q.partId) {
          partCounters[q.partId] = (partCounters[q.partId] || 0) + 1;
          partQuestionNo = partCounters[q.partId];
        }
        const marks = normalizeQuestionMarks(q.marks, testDefaultMarks);
        const imageUrl = (
          uploadedUrlByLocalId.get(q.localId) ?? q.imageUrl
        ).trim();
        const publicData: Omit<ExamQuestionPublic, "id"> = {
          questionNo: i + 1,
          text: q.text.trim(),
          imageUrl,
          options,
          marks,
          ...(isMultiPart && q.partId ? { partId: q.partId } : {}),
          ...(partQuestionNo != null ? { partQuestionNo } : {}),
        };
        publicForPartCalc.push({ id: q.questionId, ...publicData });
        // Only store an answer key when the admin actually picked one.
        const privateData =
          q.correctIndex == null
            ? undefined
            : {
                correctIndex: clamp(q.correctIndex, 0, options.length - 1),
                ...(q.explanation.trim() ? { explanation: q.explanation.trim() } : {}),
              };
        return {
          questionId: q.questionId,
          publicData,
          privateData,
        };
      });

      const totalMarks = publicForPartCalc.reduce(
        (acc, q) => acc + (q.marks || 0),
        0,
      );
      await saveQuestionsBatch({
        testId,
        items,
        testUpdates: {
          totalQuestions: publicForPartCalc.length,
          totalMarks,
          ...(isMultiPart && test?.parts
            ? { parts: recomputePartTotals(test.parts, publicForPartCalc) }
            : {}),
        },
      });

      await loadData();
      alert("Questions saved.");
    } catch (e: any) {
      console.error(e);
      alert(e?.message || "Failed to save questions.");
    } finally {
      setSaveProgress("");
      setSavingAll(false);
    }
  };

  const canImport = test?.status === "draft";

  /**
   * Saves questions from the "Add Questions" panel (or updates `replaceId`),
   * renumbering part by part so numbering stays in order.
   */
  const addFromPanel = async (items: NewQuestionInput[], replaceId?: string): Promise<string[] | null> => {
    if (hasUnsavedQuestions) {
      alert("Click Save All first. You have unsaved question changes below.");
      return null;
    }
    try {
      const ids = items.map((_, i) => (replaceId && i === 0 ? replaceId : newExamQuestionId(testId)));
      const fresh: ExamQuestionPublic[] = await Promise.all(
        items.map(async (item, i) => {
          const previous = questions.find((q) => q.id === ids[i]);
          const imageUrl = item.imageFile
            ? await uploadQuestionImage({ testId, questionId: ids[i], file: item.imageFile })
            : item.imageUrl || previous?.imageUrl || "";
          return {
            id: ids[i],
            questionNo: 0,
            text: item.text,
            imageUrl,
            options: item.options,
            marks: item.marks,
            ...(isMultiPart && item.partId ? { partId: item.partId } : {}),
          };
        }),
      );
      const byId = new Map(fresh.map((q) => [q.id, q]));
      const merged = [...questions.map((q) => byId.get(q.id) || q), ...fresh.filter((q) => !questions.some((x) => x.id === q.id))];
      const numbered = orderAndNumber(merged, isMultiPart ? test!.parts : undefined);

      await saveQuestionsBatch({
        testId,
        items: numbered.map(({ id, ...publicData }) => {
          const at = ids.indexOf(id);
          const item = at >= 0 ? items[at] : null;
          return {
            questionId: id,
            publicData: JSON.parse(JSON.stringify(publicData)),
            privateData:
              item && item.correctIndex != null
                ? { correctIndex: item.correctIndex, explanation: item.explanation }
                : undefined,
          };
        }),
        testUpdates: {
          totalQuestions: numbered.length,
          totalMarks: numbered.reduce((sum, q) => sum + (q.marks || 0), 0),
          ...(isMultiPart && test?.parts ? { parts: recomputePartTotals(test.parts, numbered) } : {}),
        },
      });
      await loadData();
      return ids;
    } catch (e: any) {
      console.error(e);
      alert(e?.message || "Could not save the question.");
      return null;
    }
  };

  const openImport = () => {
    // Importing reloads the list, which would discard unsaved edits.
    if (editorQuestions.some((q) => savedSnapshots[q.localId] !== editorSnapshot(q))) {
      alert("Click Save All first. You have unsaved question changes.");
      return;
    }
    setImportOpen(true);
  };

  const handleImported = async (result: ImportQuestionsResult) => {
    setImportOpen(false);
    const plural = (n: number) => `${n} question${n === 1 ? "" : "s"}`;
    const lines = [`Imported ${plural(result.imported)}.`];
    if (result.skipped) lines.push(`Skipped ${plural(result.skipped)} already in this test.`);
    if (result.missing) lines.push(`Not found in the source test: ${plural(result.missing)}.`);
    if (result.withoutAnswerKey) {
      lines.push(`No answer key on ${plural(result.withoutAnswerKey)}. Select the correct option and save.`);
    }
    try {
      await loadData();
    } catch (e) {
      console.error(e);
      lines.push("The list could not be refreshed. Reload the page before editing.");
    }
    alert(lines.join("\n"));
  };

  const renderQuestionCard = (q: EditorQuestion, displayPos: number) => (
    <Card key={q.localId} id={`exam-q-${q.localId}`} className="scroll-mt-24 transition-shadow">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-base">Question {displayPos + 1}</CardTitle>
          <Button variant="ghost" size="sm" className="text-rose-700 hover:bg-rose-50" onClick={() => void removeQuestion(q.localId)}>
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isMultiPart ? (
          <div className="space-y-2">
            <Label>Part</Label>
            <Select
              value={q.partId || ""}
              onValueChange={(v) => setQuestionPart(q.localId, v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Assign to a part" />
              </SelectTrigger>
              <SelectContent>
                {(test?.parts || []).map((part) => (
                  <SelectItem key={part.id} value={part.id}>
                    {formatPartLabel(part)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div className="space-y-2">
          <Label>Question (type or paste screenshot)</Label>
          <div
            className="rounded-xl border border-slate-200 bg-white p-3 space-y-3"
            onPaste={(e) => handlePasteImage(q.localId, e)}
          >
            <Textarea
              value={q.text}
              onChange={(e) => updateQuestion(q.localId, (prev) => ({ ...prev, text: e.target.value }))}
              placeholder="Type your question here, or paste an image (Ctrl+V)."
              className="min-h-24 border-slate-200"
            />

            {q.imagePreviewUrl ? (
              <ExamQuestionImageFrame
                src={q.imagePreviewUrl}
                alt={`Question ${displayPos + 1} preview`}
                questionNo={displayPos + 1}
              />
            ) : q.imageUrl ? (
              <ExamQuestionImageFrame
                src={q.imageUrl}
                alt={`Question ${displayPos + 1}`}
                questionNo={displayPos + 1}
              />
            ) : (
              <div className="text-xs text-slate-500">
                Paste a screenshot here (Ctrl+V) or use Upload.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={(el) => {
                  fileInputRefs.current[q.localId] = el;
                }}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  e.currentTarget.value = "";
                  attachImageFile(q.localId, file);
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRefs.current[q.localId]?.click()}
              >
                Upload image
              </Button>
              {(q.imagePreviewUrl || q.imageUrl) ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    updateQuestion(q.localId, (prev) => ({ ...prev, imageUrl: "" }));
                    attachImageFile(q.localId, null);
                  }}
                >
                  Remove image
                </Button>
              ) : null}
              <div className="text-[11px] text-slate-500">
                Tip: copy an image and press Ctrl+V inside the text box.
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Options</Label>
          </div>
          <div
            role="radiogroup"
            aria-label={`Correct option for question ${displayPos + 1}`}
            className="flex flex-wrap items-center gap-2"
          >
            {q.options.slice(0, 5).map((opt, optIdx) => {
              const letter = String.fromCharCode(65 + optIdx);
              const selected = q.correctIndex === optIdx;
              return (
                <button
                  key={optIdx}
                  type="button"
                  onClick={() =>
                    updateQuestion(q.localId, (prev) => ({
                      ...prev,
                      correctIndex: optIdx,
                    }))
                  }
                  className={cn(
                    "h-9 px-3 rounded-lg border text-sm font-semibold transition-colors",
                    selected
                      ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                  )}
                  aria-checked={selected}
                  role="radio"
                >
                  {letter}
                </button>
              );
            })}
          </div>
          <div className="text-[11px] text-slate-500">
            Five choices (A–E) are fixed. Click the correct letter.
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={q.explanation !== "" || explanationOpen.has(q.localId)}
              onChange={(e) => {
                if (e.target.checked) {
                  setExplanationOpen((prev) => new Set(prev).add(q.localId));
                } else {
                  setExplanationOpen((prev) => {
                    const next = new Set(prev);
                    next.delete(q.localId);
                    return next;
                  });
                  updateQuestion(q.localId, (prev) => ({ ...prev, explanation: "" }));
                }
              }}
            />
            Add Explanation (Optional)
          </label>
          {(q.explanation !== "" || explanationOpen.has(q.localId)) && (
            <>
              <Textarea
                rows={3}
                value={q.explanation}
                onChange={(e) => updateQuestion(q.localId, (prev) => ({ ...prev, explanation: e.target.value }))}
                placeholder="Why is this the correct answer? Students see it on the response sheet after the answers are released."
              />
              {q.correctIndex == null && (
                <div className="text-[11px] text-amber-700">Select the correct letter above, or the explanation cannot be saved.</div>
              )}
            </>
          )}
        </div>

        <QuestionMarksSelect
          value={normalizeQuestionMarks(q.marks, testDefaultMarks) as QuestionMarkOption}
          onChange={(v) =>
            updateQuestion(q.localId, (prev) => ({ ...prev, marks: String(v) }))
          }
          label="Marks for this question"
        />
      </CardContent>
    </Card>
  );

  if (loading) return <div className="text-sm text-slate-500">Loading questions...</div>;
  if (loadError) {
    return (
      <Card>
        <CardContent className="pt-6 flex flex-wrap items-center justify-between gap-3 text-sm text-rose-700">
          <span>{loadError}</span>
          <Button size="sm" variant="outline" onClick={() => void reloadPage()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex items-start gap-5">
      {aiOpen && isDesktop ? (
        <div
          ref={aiDock.ref}
          className="sticky top-2 z-10 shrink-0 self-start"
          style={{ width: aiWidth, height: aiDock.height }}
        >
          {renderAiPanel(() => setAiPanelOpen(false))}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize AI assistant"
            onPointerDown={startAiResize}
            onDoubleClick={() => {
              setAiWidth(400);
              localStorage.setItem(AI_WIDTH_KEY, "400");
            }}
            className="group absolute -right-3 top-0 flex h-full w-3 cursor-col-resize items-center justify-center"
          >
            <div className="h-10 w-1 rounded-full bg-slate-300 transition-colors group-hover:bg-indigo-400" />
          </div>
        </div>
      ) : null}

      {!isDesktop ? (
        <Sheet open={aiOpen} onOpenChange={setAiPanelOpen}>
          <SheetContent side="left" className="w-[94vw] max-w-md gap-0 border-0 bg-transparent p-2 shadow-none [&>button]:hidden">
            <SheetHeader className="sr-only">
              <SheetTitle>AI question assistant</SheetTitle>
              <SheetDescription>Chat with ChatGPT to draft questions and add them to this test.</SheetDescription>
            </SheetHeader>
            {renderAiPanel(() => setAiPanelOpen(false), (id) => {
              setAiPanelOpen(false);
              setTimeout(() => focusEditorQuestion(id), 350);
            })}
          </SheetContent>
        </Sheet>
      ) : null}

      <div className="min-h-[calc(100vh-8rem)] min-w-0 flex-1 space-y-4">
      <ExamWizardStepper current={2} testId={testId} />

      {test ? (
        <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#DCD3FA] bg-gradient-to-r from-ka-lav to-[#F7F5FF] p-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-ka-purple text-white">
            <Layers className="h-6 w-6" />
          </span>
          <div className="min-w-48 flex-1">
            <p className="mb-1 inline-block rounded-md bg-ka-purple px-2 py-0.5 text-[10px] font-bold text-white">CBT Admin Portal</p>
            <h2 className="text-lg font-extrabold text-ka-ink">Step 2 – Add Questions</h2>
            <p className="text-xs text-slate-600">Choose test structure, set question count and add questions.</p>
          </div>
          <div className="rounded-xl border border-[#E6E2F6] bg-white px-4 py-2 text-xs">
            <p className="font-bold text-ka-ink">Test : {test.title}</p>
            <p className="text-slate-600">Batch : {formatExamBatchLabel(test, batches)}</p>
          </div>
          <div className="flex divide-x divide-slate-200 rounded-xl bg-white px-2 py-2 shadow-sm">
            {(
              [
                [HelpCircle, "Total Questions", editorQuestions.length],
                [Trophy, "Total Marks", totals.totalMarks],
                [Layers, "Total Parts", isMultiPart ? test.parts!.length : 1],
              ] as const
            ).map(([Icon, label, value]) => (
              <div key={label} className="flex items-center gap-2 px-3">
                <Icon className="h-6 w-6 text-ka-purple" />
                <div>
                  <p className="text-[11px] font-semibold text-slate-600">{label}</p>
                  <p className="text-lg font-extrabold leading-tight text-ka-ink">{value}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {aiOpen ? null : (
        <button
          type="button"
          onClick={() => setAiPanelOpen(true)}
          className="flex w-full items-center gap-3 rounded-xl border border-[#DCD3FA] bg-white px-4 py-2 text-left hover:border-ka-purple"
        >
          <Sparkles className="h-4 w-4 text-ka-purple" />
          <span className="flex-1 text-xs font-semibold text-slate-700">Draft questions with AI — review the suggestions and add them in one click.</span>
          <span className="rounded-lg bg-ka-purple px-3 py-1 text-xs font-bold text-white">Open assistant</span>
        </button>
      )}

      {test ? (
        <div className="grid items-start gap-4 2xl:grid-cols-2 xl:grid-cols-2">
          <div className="min-w-0 space-y-4">
            <TestStructurePanel
              test={test}
              addedByPart={addedByPart}
              totalAdded={editorQuestions.length}
              disabled={savingAll}
              onSaved={(updates) => setTest((prev) => (prev ? { ...prev, ...updates } : prev))}
            />
            <div className="flex justify-between gap-3">
              <KaButton variant="outline" size="lg" icon={ArrowLeft} onClick={() => navigate(`/admin/tests/${testId}/settings?step=basics`)}>
                Back
              </KaButton>
              <KaButton size="lg" onClick={goNext} disabled={editorQuestions.length === 0}>
                Save & Next <ArrowRight className="h-4 w-4" />
              </KaButton>
            </div>
          </div>
          <div className="min-w-0 space-y-4">
            <AddQuestionPanel
              parts={isMultiPart ? test.parts : undefined}
              savedCount={questions.length}
              marksForPart={marksForPart}
              disabled={savingAll}
              canImport={canImport}
              onImport={openImport}
              onPreview={() => setPreviewOpen(true)}
              onSave={addFromPanel}
            />
            <PartProgressPanel
              parts={isMultiPart ? test.parts! : undefined}
              addedByPart={addedByPart}
              totalAdded={editorQuestions.length}
              plannedTotal={test.plannedQuestions}
            />
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <h3 className="text-base font-extrabold text-ka-ink">All Questions ({editorQuestions.length})</h3>
        <div className="flex items-end gap-3">
          <QuestionMarksSelect
            value={testDefaultMarks}
            onChange={(v) => void updateTestDefaultMarks(v)}
            label="Default marks per question"
            disabled={savingDefaultMarks}
            id="exam-default-marks"
          />
          <KaButton variant="outline" onClick={() => addQuestion(isMultiPart ? test?.parts?.[0]?.id : undefined)}>
            <Plus className="h-4 w-4" /> Add blank card
          </KaButton>
        </div>
      </div>

      {editorQuestions.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-sm text-slate-500">No questions added yet.</CardContent>
        </Card>
      ) : isMultiPart && groupedByPart ? (
        <div className="space-y-6">
          {groupedByPart.map(({ part, items }) => (
            <div key={part.id} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/60 px-3 py-2">
                <div>
                  <div className="text-sm font-bold text-indigo-900">{formatPartLabel(part)}</div>
                  <div className="text-[11px] text-indigo-700">
                    {items.length} question{items.length === 1 ? "" : "s"} •{" "}
                    {items.reduce((sum, { q }) => sum + (normalizeQuestionMarks(q.marks, testDefaultMarks) || 0), 0)} marks
                  </div>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => addQuestion(part.id)}>
                  <Plus className="w-4 h-4 mr-1.5" />
                  Add to {part.label}
                </Button>
              </div>
              {items.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                  No questions in this part yet.
                </div>
              ) : (
                <div className="space-y-4">
                  {items.map(({ q, displayPos }) => renderQuestionCard(q, displayPos))}
                </div>
              )}
            </div>
          ))}
          {unassignedQuestions.length > 0 ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-sm font-bold text-amber-900">
                Unassigned questions
              </div>
              <div className="space-y-4">
                {unassignedQuestions.map(({ q, displayPos }) => renderQuestionCard(q, displayPos))}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          {editorQuestions.map((q, idx) => renderQuestionCard(q, idx))}
        </div>
      )}

      {hasUnsavedQuestions ? (
        <div className="sticky bottom-4 z-20">
          <div className="mx-auto flex max-w-xl flex-wrap items-center justify-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-3 shadow-md">
            <span className="text-xs font-bold text-amber-900">You have unsaved question changes.</span>
            <KaButton icon={Save} onClick={() => void saveAll()} disabled={savingAll}>
              {savingAll ? saveProgress || "Saving..." : "Save All"}
            </KaButton>
          </div>
        </div>
      ) : null}

      {previewOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setPreviewOpen(false)}>
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white" onClick={(e) => e.stopPropagation()}>
            <KaPanel
              tone="navy"
              title={`Preview – ${test?.title || ""}`}
              className="flex max-h-[85vh] flex-col border-0"
              bodyClassName="overflow-y-auto"
              action={
                <button type="button" aria-label="Close preview" onClick={() => setPreviewOpen(false)}>
                  <X className="h-5 w-5" />
                </button>
              }
            >
              <ol className="space-y-4">
                {questions.map((q, i) => (
                  <li key={q.id} className="border-b border-slate-100 pb-3 text-sm">
                    <p className="whitespace-pre-wrap font-semibold">
                      {i + 1}. <QuestionText text={q.text} />
                    </p>
                    {q.imageUrl ? <img src={q.imageUrl} alt="" className="mt-2 max-h-60 rounded border" /> : null}
                    <ul className="mt-1 space-y-0.5">
                      {q.options.map((o, j) => (
                        <li key={j}>
                          <b>{String.fromCharCode(65 + j)}.</b> {o}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </KaPanel>
          </div>
        </div>
      ) : null}

      {importOpen && test ? (
        <ImportQuestionsDialog
          targetTest={test}
          existingQuestions={questions}
          onClose={() => setImportOpen(false)}
          onImported={(result) => void handleImported(result)}
        />
      ) : null}
      </div>
    </div>
  );
}


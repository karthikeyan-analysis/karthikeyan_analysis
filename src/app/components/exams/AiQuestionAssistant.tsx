import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  ArrowDown,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  Lightbulb,
  ListPlus,
  PanelLeftClose,
  Plus,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
} from "lucide-react";
import { cn } from "../ui/utils";
import { Button } from "../ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import {
  askQuestionAssistant,
  type AiChatMessage,
  type AiDifficulty,
  type AiSuggestedQuestion,
} from "../../features/exams/aiAssistantApi";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

type Suggestion = AiSuggestedQuestion & {
  sid: string;
  /** Set once the question has been added to the test editor. */
  addedLocalId?: string;
};

type UiMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  questions?: Suggestion[];
  error?: boolean;
};

export type AiPanelPart = { id: string; label: string };

export interface AiQuestionAssistantProps {
  testId: string;
  testTitle: string;
  subject: string;
  /** Present only for multi-part tests. */
  parts?: AiPanelPart[];
  /** First lines of questions already in the editor, so the AI avoids duplicates. */
  existingQuestionTexts: string[];
  /** Adds questions to the editor (unsaved) and returns their editor ids. */
  onAddQuestions: (items: AiSuggestedQuestion[], partId?: string) => string[];
  onFocusQuestion: (localId: string) => void;
  onClose?: () => void;
  className?: string;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const LETTERS = ["A", "B", "C", "D", "E"];
const COUNT_OPTIONS = [3, 5, 10, 15, 20];
const LANGUAGES = ["Auto", "English", "Tamil", "Hindi", "Telugu", "Malayalam", "Kannada"];
const STORAGE_PREFIX = "ai-assistant-chat:";
const MAX_STORED_MESSAGES = 30;

let uid = 0;
const nextId = (p: string) => `${p}-${Date.now().toString(36)}-${(uid++).toString(36)}`;

function loadChat(testId: string): UiMessage[] {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + testId);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((m) => m && !m.error) : [];
  } catch {
    return [];
  }
}

function saveChat(testId: string, messages: UiMessage[]) {
  try {
    if (!messages.length) localStorage.removeItem(STORAGE_PREFIX + testId);
    else localStorage.setItem(STORAGE_PREFIX + testId, JSON.stringify(messages.slice(-MAX_STORED_MESSAGES)));
  } catch {
    /* storage full / disabled: the chat simply isn't persisted */
  }
}

/** Plain-text form of a suggestion; used for copy and as chat memory for the model. */
function questionToText(q: AiSuggestedQuestion, n?: number): string {
  const head = n ? `${n}. ` : "";
  const opts = q.options.map((o, i) => `${LETTERS[i]}) ${o}`).join("\n");
  return `${head}${q.text}\n${opts}\nAnswer: ${LETTERS[q.correctIndex]}`;
}

/** What the model "remembers" of an assistant turn, including the questions it produced. */
function toApiMessages(messages: UiMessage[]): AiChatMessage[] {
  return messages
    .filter((m) => !m.error && (m.content || m.questions?.length))
    .map((m) => {
      if (m.role === "user" || !m.questions?.length) return { role: m.role, content: m.content };
      const list = m.questions.map((q, i) => questionToText(q, i + 1)).join("\n\n");
      return { role: "assistant" as const, content: `${m.content}\n\n[Questions generated]\n${list}` };
    });
}

/** Minimal, safe markdown: **bold**, `code`, _italic_, bullet and numbered lists. */
function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4)
      return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2)
      return <code key={i} className="rounded bg-slate-200/70 px-1 py-0.5 text-[0.85em]">{part.slice(1, -1)}</code>;
    if (part.startsWith("_") && part.endsWith("_") && part.length > 2)
      return <em key={i}>{part.slice(1, -1)}</em>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(
      <Tag key={blocks.length} className={cn("my-1 space-y-0.5 pl-5", list.ordered ? "list-decimal" : "list-disc")}>
        {list.items.map((it, i) => <li key={i}>{renderInline(it)}</li>)}
      </Tag>,
    );
    list = null;
  };
  for (const line of text.split("\n")) {
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const num = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || num) {
      const ordered = Boolean(num);
      if (list && list.ordered !== ordered) flush();
      list = list ?? { ordered, items: [] };
      list.items.push((bullet || num)![1]);
      continue;
    }
    flush();
    if (!line.trim()) continue;
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    blocks.push(
      <p key={blocks.length} className={cn("my-1", heading && "font-semibold")}>
        {renderInline(heading ? heading[1] : line)}
      </p>,
    );
  }
  flush();
  return <>{blocks}</>;
}

const DIFFICULTY_STYLE: Record<string, string> = {
  easy: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  medium: "bg-amber-50 text-amber-700 ring-amber-200",
  hard: "bg-rose-50 text-rose-700 ring-rose-200",
};

/* -------------------------------------------------------------------------- */
/* Suggestion card                                                            */
/* -------------------------------------------------------------------------- */

function SuggestionCard({
  q,
  index,
  onAdd,
  onSetCorrect,
  onView,
  disabled,
}: {
  q: Suggestion;
  index: number;
  onAdd: () => void;
  onSetCorrect: (i: number) => void;
  onView: () => void;
  disabled: boolean;
}) {
  const [showWhy, setShowWhy] = useState(false);
  const [copied, setCopied] = useState(false);
  const added = Boolean(q.addedLocalId);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(questionToText(q));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <div
      className={cn(
        "rounded-xl border bg-white p-3 shadow-sm transition-colors",
        added ? "border-emerald-200 bg-emerald-50/40" : "border-slate-200 hover:border-indigo-200",
      )}
    >
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="flex h-5 min-w-5 items-center justify-center rounded-md bg-indigo-600 px-1 text-[11px] font-bold text-white">
          {index + 1}
        </span>
        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ring-1", DIFFICULTY_STYLE[q.difficulty] || DIFFICULTY_STYLE.medium)}>
          {q.difficulty}
        </span>
        {q.topic ? (
          <span className="max-w-[10rem] truncate rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
            {q.topic}
          </span>
        ) : null}
      </div>

      <p className="whitespace-pre-wrap text-[13px] font-medium leading-snug text-slate-900">{q.text}</p>

      <ul className="mt-2 space-y-1" role="radiogroup" aria-label="Correct answer">
        {q.options.map((opt, i) => {
          const correct = i === q.correctIndex;
          return (
            <li key={i}>
              <button
                type="button"
                role="radio"
                aria-checked={correct}
                disabled={added}
                title={added ? undefined : correct ? "Marked as correct answer" : "Click to mark as the correct answer"}
                onClick={() => onSetCorrect(i)}
                className={cn(
                  "flex w-full items-start gap-2 rounded-lg border px-2 py-1.5 text-left text-xs transition-colors",
                  correct
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                    : "border-slate-200 bg-white text-slate-700",
                  !added && !correct && "hover:bg-slate-50",
                  added && "cursor-default",
                )}
              >
                <span
                  className={cn(
                    "mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                    correct ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600",
                  )}
                >
                  {correct ? <Check className="h-3 w-3" /> : LETTERS[i]}
                </span>
                <span className="min-w-0 break-words">{opt}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {q.explanation ? (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setShowWhy((v) => !v)}
            className="flex items-center gap-1 text-[11px] font-medium text-indigo-700 hover:text-indigo-900"
          >
            {showWhy ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            <Lightbulb className="h-3 w-3" />
            Why {LETTERS[q.correctIndex]}?
          </button>
          {showWhy ? (
            <p className="mt-1 rounded-lg bg-indigo-50/70 px-2.5 py-2 text-[11.5px] leading-relaxed text-slate-700">
              {q.explanation}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 flex items-center gap-2">
        {added ? (
          <>
            <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
              <Check className="h-3.5 w-3.5" /> Added to test
            </span>
            <Button type="button" variant="ghost" size="sm" className="ml-auto h-7 px-2 text-xs" onClick={onView}>
              <Eye className="mr-1 h-3.5 w-3.5" /> View
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              className="h-7 bg-indigo-600 px-2.5 text-xs hover:bg-indigo-700"
              onClick={onAdd}
              disabled={disabled}
            >
              <Plus className="mr-1 h-3.5 w-3.5" /> Add to test
            </Button>
            <Button type="button" variant="ghost" size="sm" className="ml-auto h-7 px-2 text-xs text-slate-600" onClick={() => void copy()}>
              {copied ? <Check className="mr-1 h-3.5 w-3.5" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Panel                                                                      */
/* -------------------------------------------------------------------------- */

export default function AiQuestionAssistant({
  testId,
  testTitle,
  subject,
  parts,
  existingQuestionTexts,
  onAddQuestions,
  onFocusQuestion,
  onClose,
  className,
}: AiQuestionAssistantProps) {
  const [messages, setMessages] = useState<UiMessage[]>(() => loadChat(testId));
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<AiDifficulty>("auto");
  const [language, setLanguage] = useState("Auto");
  const [targetPart, setTargetPart] = useState<string>(parts?.[0]?.id || "");
  const [showOptions, setShowOptions] = useState(false);
  const [atBottom, setAtBottom] = useState(true);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** Bumped by Stop / New chat so a late response is discarded. */
  const requestToken = useRef(0);

  useEffect(() => {
    saveChat(testId, messages);
  }, [testId, messages]);

  useEffect(() => {
    if (parts?.length && !parts.some((p) => p.id === targetPart)) setTargetPart(parts[0].id);
  }, [parts, targetPart]);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  useEffect(() => {
    scrollToBottom(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (atBottom) scrollToBottom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, busy]);

  const targetPartLabel = parts?.find((p) => p.id === targetPart)?.label;

  const quickPrompts = useMemo(() => {
    const subj = subject?.trim();
    const on = subj ? ` on ${subj}` : "";
    return [
      { label: `Generate ${count} questions${on}`, prompt: `Generate ${count} multiple-choice questions${on}.` },
      { label: "Previous-year style questions", prompt: `Write ${count} exam-style multiple-choice questions${on} in the style of previous-year competitive exam papers.` },
      { label: "Concept-based, with tricky options", prompt: `Create ${count} concept-based questions${on} with plausible, tricky distractors.` },
      { label: "Suggest topics to cover", prompt: `Suggest the key topics I should cover in a test${on}, with a recommended number of questions per topic. Don't generate questions yet.` },
    ];
  }, [subject, count]);

  const send = useCallback(
    async (text: string, base: UiMessage[] = messages) => {
      const content = text.trim();
      if (!content || busy) return;
      const userMsg: UiMessage = { id: nextId("u"), role: "user", content };
      const history = [...base, userMsg];
      setMessages(history);
      setInput("");
      setBusy(true);
      setAtBottom(true);
      const token = ++requestToken.current;
      try {
        const res = await askQuestionAssistant({
          messages: toApiMessages(history),
          context: {
            testTitle,
            subject,
            partLabel: targetPartLabel,
            difficulty,
            language: language === "Auto" ? undefined : language,
            questionCount: count,
            existingQuestions: existingQuestionTexts,
          },
        });
        if (token !== requestToken.current) return;
        setMessages((prev) => [
          ...prev,
          {
            id: nextId("a"),
            role: "assistant",
            content: res.reply,
            questions: res.questions.map((q) => ({ ...q, sid: nextId("q") })),
          },
        ]);
      } catch (e: any) {
        if (token !== requestToken.current) return;
        setMessages((prev) => [
          ...prev,
          { id: nextId("e"), role: "assistant", content: e?.message || "Something went wrong.", error: true },
        ]);
      } finally {
        if (token === requestToken.current) setBusy(false);
      }
    },
    [busy, messages, testTitle, subject, targetPartLabel, difficulty, language, count, existingQuestionTexts],
  );

  const stop = () => {
    requestToken.current += 1;
    setBusy(false);
  };

  const newChat = () => {
    if (messages.length > 0 && !confirm("Start a new chat? The current conversation will be cleared (questions already added stay in your test).")) return;
    requestToken.current += 1;
    setBusy(false);
    setMessages([]);
    setInput("");
    inputRef.current?.focus();
  };

  const retryLast = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    // Drop everything after (and including) the failed attempt's user message, then resend.
    const idx = messages.findIndex((m) => m.id === lastUser.id);
    const base = messages.slice(0, idx);
    setMessages(base);
    void send(lastUser.content, base);
  };

  const patchSuggestion = (msgId: string, sid: string, patch: Partial<Suggestion>) =>
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.questions
          ? { ...m, questions: m.questions.map((q) => (q.sid === sid ? { ...q, ...patch } : q)) }
          : m,
      ),
    );

  const addSuggestions = (msg: UiMessage, only?: Suggestion) => {
    const pending = (only ? [only] : msg.questions || []).filter((q) => !q.addedLocalId);
    if (!pending.length) return;
    const ids = onAddQuestions(pending, parts?.length ? targetPart || parts[0].id : undefined);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id && m.questions
          ? {
              ...m,
              questions: m.questions.map((q) => {
                const at = pending.findIndex((p) => p.sid === q.sid);
                return at >= 0 ? { ...q, addedLocalId: ids[at] } : q;
              }),
            }
          : m,
      ),
    );
  };

  const lastAssistantWithQuestions = [...messages].reverse().find((m) => m.role === "assistant" && m.questions?.length);
  const followUps = lastAssistantWithQuestions && messages[messages.length - 1]?.id === lastAssistantWithQuestions.id && !busy
    ? [
        { label: "Generate more", prompt: `Generate ${count} more different questions on the same topic.` },
        { label: "Make them harder", prompt: "Rewrite these questions to be harder, keeping the topics." },
        { label: "Make them easier", prompt: "Rewrite these questions to be easier, keeping the topics." },
        { label: "Improve the options", prompt: "Make the wrong options more plausible and keep the correct answers unchanged." },
      ]
    : [];

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(input);
    }
  };

  return (
    <section
      aria-label="AI question assistant"
      className={cn("flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-900/5", className)}
    >
      {/* Header */}
      <header className="relative shrink-0 overflow-hidden bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 px-4 py-3 text-white">
        <div className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-white/10" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold leading-tight">AI Question Assistant</h2>
            <p className="truncate text-[11px] text-indigo-100">
              {subject ? `${subject} · ` : ""}Powered by ChatGPT
            </p>
          </div>
          <button
            type="button"
            onClick={newChat}
            disabled={!messages.length && !busy}
            className="rounded-lg p-1.5 text-indigo-100 transition hover:bg-white/15 hover:text-white disabled:opacity-40"
            title="New chat"
            aria-label="New chat"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-indigo-100 transition hover:bg-white/15 hover:text-white"
              title="Hide assistant"
              aria-label="Hide assistant"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </header>

      {/* Generation options */}
      <div className="shrink-0 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
        <button
          type="button"
          onClick={() => setShowOptions((v) => !v)}
          className="flex w-full items-center gap-1.5 text-[11px] font-medium text-slate-600 hover:text-slate-900"
          aria-expanded={showOptions}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Generation options
          <span className="ml-1 truncate font-normal text-slate-400">
            {count} questions · {difficulty === "auto" ? "any difficulty" : difficulty}
            {language !== "Auto" ? ` · ${language}` : ""}
            {targetPartLabel ? ` · ${targetPartLabel}` : ""}
          </span>
          <ChevronDown className={cn("ml-auto h-3.5 w-3.5 transition-transform", showOptions && "rotate-180")} />
        </button>
        {showOptions ? (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Questions</span>
              <Select value={String(count)} onValueChange={(v) => setCount(Number(v))}>
                <SelectTrigger className="h-8 bg-white text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {COUNT_OPTIONS.map((n) => <SelectItem key={n} value={String(n)}>{n} questions</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Difficulty</span>
              <Select value={difficulty} onValueChange={(v) => setDifficulty(v as AiDifficulty)}>
                <SelectTrigger className="h-8 bg-white text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto</SelectItem>
                  <SelectItem value="easy">Easy</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="hard">Hard</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Language</span>
              <Select value={language} onValueChange={setLanguage}>
                <SelectTrigger className="h-8 bg-white text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            {parts?.length ? (
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Add to part</span>
                <Select value={targetPart} onValueChange={setTargetPart}>
                  <SelectTrigger className="h-8 bg-white text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {parts.map((p) => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Conversation */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
          }}
          className="h-full space-y-4 overflow-y-auto overscroll-contain px-3 py-4"
          aria-live="polite"
        >
          {messages.length === 0 ? (
            <div className="flex flex-col items-center px-2 pt-4 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-100 to-violet-100 text-indigo-600">
                <Sparkles className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">What should we write today?</h3>
              <p className="mt-1 max-w-[17rem] text-xs leading-relaxed text-slate-500">
                Describe a topic, paste a passage, or ask for ideas. I'll suggest questions with answers that you can add to this test in one click.
              </p>
              <div className="mt-4 w-full space-y-2">
                {quickPrompts.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => void send(p.prompt)}
                    className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-800"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                    <span className="min-w-0 flex-1 truncate">{p.label}</span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((m) => {
            if (m.role === "user") {
              return (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-indigo-600 px-3 py-2 text-[13px] leading-snug text-white shadow-sm">
                    {m.content}
                  </div>
                </div>
              );
            }
            const pendingCount = m.questions?.filter((q) => !q.addedLocalId).length ?? 0;
            return (
              <div key={m.id} className="flex gap-2">
                <div className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full", m.error ? "bg-rose-100 text-rose-600" : "bg-indigo-100 text-indigo-600")}>
                  {m.error ? <AlertCircle className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className={cn("rounded-2xl rounded-tl-md px-3 py-2 text-[13px] leading-snug", m.error ? "bg-rose-50 text-rose-800" : "bg-slate-100 text-slate-800")}>
                    <Markdown text={m.content} />
                    {m.error ? (
                      <button type="button" onClick={retryLast} className="mt-1 text-xs font-semibold text-rose-700 underline underline-offset-2">
                        Try again
                      </button>
                    ) : null}
                  </div>

                  {m.questions?.length ? (
                    <>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          {m.questions.length} suggested question{m.questions.length === 1 ? "" : "s"}
                        </span>
                        {pendingCount > 0 ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 border-indigo-200 px-2.5 text-xs text-indigo-700 hover:bg-indigo-50"
                            onClick={() => addSuggestions(m)}
                          >
                            <ListPlus className="mr-1 h-3.5 w-3.5" />
                            Add {pendingCount === m.questions.length ? "all" : `remaining ${pendingCount}`}
                          </Button>
                        ) : (
                          <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <Check className="h-3.5 w-3.5" /> All added
                          </span>
                        )}
                      </div>
                      {m.questions.map((q, i) => (
                        <SuggestionCard
                          key={q.sid}
                          q={q}
                          index={i}
                          disabled={busy}
                          onAdd={() => addSuggestions(m, q)}
                          onSetCorrect={(ci) => !q.addedLocalId && patchSuggestion(m.id, q.sid, { correctIndex: ci })}
                          onView={() => q.addedLocalId && onFocusQuestion(q.addedLocalId)}
                        />
                      ))}
                      {pendingCount < m.questions.length ? (
                        <p className="text-[11px] text-slate-500">
                          Added questions are in your editor. Click <strong>Save All</strong> to keep them.
                        </p>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </div>
            );
          })}

          {busy ? (
            <div className="flex gap-2">
              <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
                <Sparkles className="h-3.5 w-3.5 animate-pulse" />
              </div>
              <div className="flex items-center gap-2 rounded-2xl rounded-tl-md bg-slate-100 px-3 py-2.5 text-xs text-slate-600">
                <span className="flex gap-1" aria-hidden>
                  {[0, 150, 300].map((d) => (
                    <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400" style={{ animationDelay: `${d}ms` }} />
                  ))}
                </span>
                Writing questions…
              </div>
            </div>
          ) : null}
        </div>

        {!atBottom && messages.length > 0 ? (
          <button
            type="button"
            onClick={() => scrollToBottom()}
            className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-600 shadow-md hover:bg-slate-50"
          >
            <ArrowDown className="h-3 w-3" /> Latest
          </button>
        ) : null}
      </div>

      {/* Composer */}
      <footer className="shrink-0 border-t border-slate-100 bg-white p-3">
        {followUps.length ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {followUps.map((f) => (
              <button
                key={f.label}
                type="button"
                onClick={() => void send(f.prompt)}
                className="rounded-full border border-indigo-200 bg-indigo-50/60 px-2.5 py-1 text-[11px] font-medium text-indigo-700 transition hover:bg-indigo-100"
              >
                {f.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-1.5 transition focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-100">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            maxLength={4000}
            placeholder="Ask for questions, e.g. “5 hard questions on Newton's laws”"
            aria-label="Message the AI assistant"
            className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-[13px] leading-snug text-slate-900 outline-none placeholder:text-slate-400 [field-sizing:content]"
          />
          {busy ? (
            <button
              type="button"
              onClick={stop}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-white transition hover:bg-slate-900"
              title="Stop"
              aria-label="Stop generating"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void send(input)}
              disabled={!input.trim()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white transition hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400"
              title="Send (Enter)"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          )}
        </div>
        <p className="mt-1.5 text-center text-[10px] text-slate-400">
          AI can make mistakes. Check every answer before publishing.
        </p>
      </footer>
    </section>
  );
}

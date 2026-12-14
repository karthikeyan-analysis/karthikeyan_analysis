import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useAuth } from "../../context/AuthContext";
import bannerImage from "../../../banner.jpeg";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Badge } from "../../components/ui/badge";
import { cn } from "../../components/ui/utils";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Checkbox } from "../../components/ui/checkbox";
import { PLATFORM_INSTRUCTIONS_TEXT } from "./cbtInstructions";
import instruction1 from "../../../instructions/1.jpg";
import instruction2 from "../../../instructions/2.jpg";
import instruction3 from "../../../instructions/3.jpg";
import instruction4 from "../../../instructions/4.jpg";
import instruction5 from "../../../instructions/5.jpg";
import instruction6 from "../../../instructions/6.jpg";
import instruction7 from "../../../instructions/7.jpg";
import instruction8 from "../../../instructions/8.jpg";
import instruction9 from "../../../instructions/9.jpg";
import {
  getAttempt,
  getExamTest,
  getReleasedAnswerKeys,
  listPublicQuestions,
  markRejoinApprovalUsed,
  requestRejoinApproval,
  saveAttemptProgress,
  startAttempt,
  submitExamAttemptOnServer,
  subscribeToTest,
} from "../../features/exams/examApi";
import StudentPhotoImage from "../../components/StudentPhotoImage";
import ParticipantVideoTile from "../../components/liveClasses/ParticipantVideoTile";
import {
  examIncludesBatch,
  formatExamBatchLabel,
} from "../../features/exams/examBatchUtils";
import { useStudentPhoto } from "../../features/students/useStudentPhoto";
import { useData } from "../../context/DataContext";
import type {
  ExamQuestionPrivate,
  ExamQuestionPublic,
  ExamTest,
} from "../../features/exams/types";
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert";
import {
  Award,
  Camera,
  Clock,
  Eye,
  FileQuestion,
  Flag,
  Layers,
  Loader2,
  Megaphone,
  Pause,
  Radio,
  Save,
  ShieldAlert,
  Smartphone,
  Timer,
  Video,
  Volume2,
  VolumeX,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import MobileMonitorPanel from "../../components/exams/MobileMonitorPanel";
import { endMonitorSession } from "../../features/monitoring/monitorApi";
import { useMonitorLink } from "../../features/monitoring/useMonitorLink";
import { getEffectiveExamSettings } from "../../features/exams/settings";
import { isPhoneOrTablet } from "../../features/exams/deviceUtils";
import { formatPartLabel } from "../../features/exams/examScoring";
import { sha256Base64 } from "../../features/exams/password";
import { ExamQuestionImageFrame } from "../../components/exams/ExamQuestionImageFrame";
import {
  preloadAllImages,
  preloadNow,
} from "../../features/exams/imagePreloader";
import {
  canStartNewExamAttempt,
  getExamWindowStatus,
} from "../../features/exams/examAvailability";
import {
  subscribeToActiveLiveTestForTest,
  upsertLiveTestPresence,
} from "../../features/liveTests/liveTestApi";
import {
  subscribeToLiveTestPresence,
  subscribeToLiveTestSession,
} from "../../features/liveTests/liveTestApi";
import { toast } from "sonner";
import { useLiveTestPresence } from "../../features/liveTests/useLiveTestPresence";
import type { LiveTestSession } from "../../features/liveTests/liveTestTypes";
import { enrolledStudentsCanAccessTest } from "../../features/exams/settings";

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

/** Fisher-Yates in-place shuffle — each call produces an independent random permutation. */
function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Races a promise against a wall-clock timeout so a hanging Firestore write can't freeze the UI. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(
        () => reject(new Error("Request timed out. Check your connection.")),
        ms,
      ),
    ),
  ]);
}

function formatTimeLeft(totalSeconds: number) {
  const s = clamp(Math.floor(totalSeconds), 0, Number.MAX_SAFE_INTEGER);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0)
    return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

/** Passport-style label initials when no photo URL. */
function initialsFromName(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0] + parts[parts.length - 1]![0]).toUpperCase();
}

export default function TakeExam({
  embeddedTestId,
  onEmbeddedClose,
}: {
  embeddedTestId?: string;
  onEmbeddedClose?: () => void;
} = {}) {
  const { id: paramId } = useParams();
  const id = embeddedTestId || paramId;
  const navigate = useNavigate();
  const handleExit = () => {
    if (onEmbeddedClose) {
      onEmbeddedClose();
    } else {
      navigate("/student/tests");
    }
  };
  const { user } = useAuth();
  const { batches } = useData();
  const { photoURL } = useStudentPhoto();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [saving, setSaving] = useState(false);

  const [test, setTest] = useState<ExamTest | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionPublic[]>([]);
  const [correctKeys, setCorrectKeys] = useState<ExamQuestionPrivate[] | null>(
    null,
  );

  const [pwInput, setPwInput] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwVerified, setPwVerified] = useState(false);
  const [pwChecking, setPwChecking] = useState(false);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number | null>>({});
  const [markedForReview, setMarkedForReview] = useState<string[]>([]);
  const [visited, setVisited] = useState<Record<string, true>>({});
  const [attemptStartedAtIso, setAttemptStartedAtIso] = useState<string | null>(
    null,
  );
  const [attemptSubmittedAtIso, setAttemptSubmittedAtIso] = useState<
    string | null
  >(null);
  const [attemptStatus, setAttemptStatus] = useState<
    "in_progress" | "submitted" | null
  >(null);
  const [score, setScore] = useState<{
    score: number;
    maxScore: number;
  } | null>(null);
  const [closedForNewAttempts, setClosedForNewAttempts] = useState(false);
  const [testLoadError, setTestLoadError] = useState<string | null>(null);
  const [testReloadKey, setTestReloadKey] = useState(0);
  const [questionsLoadError, setQuestionsLoadError] = useState<string | null>(null);
  const [questionsReloadKey, setQuestionsReloadKey] = useState(0);
  const [rejoinBlocked, setRejoinBlocked] = useState(false);
  const [requestingRejoin, setRequestingRejoin] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const autosaveTimer = useRef<number | null>(null);

  // Live Test & Video Proctoring Integration
  const [liveSession, setLiveSession] = useState<LiveTestSession | null>(null);
  const [showAdminStream, setShowAdminStream] = useState(true);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [showTabWarningModal, setShowTabWarningModal] = useState(false);

  useEffect(() => {
    if (!id) return;
    const unsub = subscribeToActiveLiveTestForTest(id, (session) => {
      setLiveSession(session);
    });
    return unsub;
  }, [id]);

  const totalAnsweredCount = useMemo(
    () =>
      Object.values(answers).filter((v) => v !== null && v !== undefined)
        .length,
    [answers],
  );

  const { partyTracks, roster, myPresence, cameraStatus, camera } =
    useLiveTestPresence({
      sessionId: liveSession?.id || "",
      uid: user?.id || "",
      name: user?.name || "Student",
      role: "student",
      currentQuestionIndex: currentIndex,
      totalAnswered: totalAnsweredCount,
      totalQuestions: questions.length,
      isSubmitted: attemptStatus === "submitted",
    });

  const studentCamVideoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!liveSession?.id) return;
    try {
      camera.enableSource();
      camera.startBroadcasting();
    } catch (e) {
      console.warn("Student camera start notice:", e);
    }
  }, [liveSession?.id, camera]);

  useEffect(() => {
    const sub = camera.broadcastTrack$.subscribe((bt) => {
      const el = studentCamVideoRef.current;
      if (!el) return;
      const track =
        bt && typeof bt === "object" && "track" in bt ? (bt as any).track : bt;
      if (track) {
        const ms = new MediaStream();
        ms.addTrack(track as MediaStreamTrack);
        el.srcObject = ms;
      } else {
        el.srcObject = null;
      }
    });
    return () => sub.unsubscribe();
  }, [camera.broadcastTrack$]);

  const proctorPresence = useMemo(() => {
    if (!liveSession) return null;

    // Rule 1: Admin priority — if an active Admin is in room roster, prioritize Admin stream!
    const adminInRoster =
      roster.find(
        (p) =>
          (p.role === "admin" || p.uid === liveSession.startedByUid) &&
          p.videoTrack,
      ) ||
      roster.find(
        (p) => p.role === "admin" || p.uid === liveSession.startedByUid,
      );

    if (adminInRoster) return adminInRoster;

    // Rule 2: Co-Host priority — if Co-Host assigned/present, show Co-Host stream
    const cohostInRoster =
      roster.find(
        (p) =>
          (p.role === "cohost" ||
            (liveSession.coHostId && p.uid === liveSession.coHostId) ||
            (liveSession.coHostEmail &&
              p.email?.toLowerCase() ===
                liveSession.coHostEmail.toLowerCase())) &&
          p.videoTrack,
      ) ||
      roster.find(
        (p) =>
          p.role === "cohost" ||
          (liveSession.coHostId && p.uid === liveSession.coHostId) ||
          (liveSession.coHostEmail &&
            p.email?.toLowerCase() === liveSession.coHostEmail.toLowerCase()),
      );

    if (cohostInRoster) return cohostInRoster;

    // Rule 3: Fallback proctor
    return {
      id: liveSession.coHostId || liveSession.startedByUid || "proctor",
      uid: liveSession.coHostId || liveSession.startedByUid || "proctor",
      name:
        liveSession.coHostName ||
        liveSession.adminName ||
        "Proctor / Instructor",
      role: (liveSession.coHostId ? "cohost" : "admin") as any,
      sessionId: liveSession.id,
      cameraStatus: "active" as const,
      tabSwitchCount: 0,
      isTabActive: true,
      currentQuestionIndex: 0,
      totalAnswered: 0,
      totalQuestions: 0,
      isSubmitted: false,
      updatedAt: new Date().toISOString(),
    };
  }, [roster, liveSession]);

  // Real-time listener for force-submit trigger or session end from Admin/Co-Host
  const forceSubmittedHandled = useRef(false);
  // The listeners below outlive many renders; the ref gives them the current
  // submit handler, so they never send stale answers.
  const submitRef = useRef<(forcedByAdmin?: boolean) => Promise<void>>(
    async () => {},
  );
  useEffect(() => {
    if (!liveSession?.id || !user?.id || attemptStatus !== "in_progress") return;
    const unsubPresence = subscribeToLiveTestPresence(
      liveSession.id,
      (list) => {
        const selfPres = list.find((p) => p.uid === user.id);
        if (selfPres?.forceSubmittedByAdmin && !forceSubmittedHandled.current) {
          forceSubmittedHandled.current = true;
          toast.warning(
            "⚠️ Your exam has been force-submitted by the instructor.",
          );
          void submitRef.current(true);
        }
      },
    );
    const unsubSession = subscribeToLiveTestSession(liveSession.id, (sess) => {
      if (sess?.status === "ended" && !forceSubmittedHandled.current) {
        forceSubmittedHandled.current = true;
        toast.warning("⚠️ The instructor has ended this live test session.");
        void submitRef.current();
      }
    });
    return () => {
      unsubPresence();
      unsubSession();
    };
  }, [liveSession?.id, user?.id, attemptStatus]);

  // Tab Switch / Focus Loss Proctoring Detector
  useEffect(() => {
    if (!liveSession || attemptStatus === "submitted") return;

    const handleBlur = () => {
      setTabSwitchCount((prev) => {
        const next = prev + 1;
        if (liveSession?.id && user?.id) {
          void upsertLiveTestPresence(liveSession.id, user.id, {
            name: user.name || "Student",
            role: "student",
            tabSwitchCount: next,
            isTabActive: false,
          });
        }
        return next;
      });
    };

    const handleFocus = () => {
      if (liveSession?.id && user?.id) {
        void upsertLiveTestPresence(liveSession.id, user.id, {
          name: user.name || "Student",
          role: "student",
          isTabActive: true,
        });
      }
    };

    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    return () => {
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
    };
  }, [liveSession, attemptStatus, user?.id, user?.name]);

  // Prefetch cache: populated as soon as testId+uid are known, before instructions are shown.
  // Using a ref (not state) so reading it inside the main effect never triggers a re-run.
  const prefetchedQsRef = useRef<ExamQuestionPublic[] | null>(null);
  const prefetchedForTestId = useRef<string>("");

  const nowTick = useNowTicker(1000);

  // Student opened the test before its scheduled start: keep it locked, then
  // reload once the start time arrives so the attempt can begin normally.
  const waitingForStart = Boolean(
    closedForNewAttempts &&
    !attemptStatus &&
    test &&
    getExamWindowStatus(test) === "upcoming",
  );
  useEffect(() => {
    if (!waitingForStart || !test) return;
    if (nowTick >= new Date(test.startAt).getTime()) window.location.reload();
  }, [nowTick, test, waitingForStart]);

  const testId = id || "";
  const uid = user?.id || "";
  const isGuestParticipant =
    user?.isGuestExamParticipant === true && user.guestExamTestId === testId;
  const pwSessionKey = useMemo(
    () => `exam_pw_ok:${testId}:${uid}`,
    [testId, uid],
  );
  const instructionsSessionKey = useMemo(
    () => `cbt_instr_ok:${testId}:${uid}`,
    [testId, uid],
  );
  const examSessionKey = useMemo(
    () => `exam_session_ok:${testId}:${uid}`,
    [testId, uid],
  );
  const [instructionsOk, setInstructionsOk] = useState(false);
  const [instructionsChecked, setInstructionsChecked] = useState(false);

  useEffect(() => {
    if (!uid || !testId) return;
    setInstructionsOk(localStorage.getItem(instructionsSessionKey) === "1");
  }, [instructionsSessionKey, testId, uid]);

  const endAtMs = test ? new Date(test.endAt).getTime() : 0;

  const attemptStartedAtMs = attemptStartedAtIso
    ? new Date(attemptStartedAtIso).getTime()
    : null;

  const durationMs = (test?.durationMinutes || 0) * 60 * 1000;
  const hardEndMs = useMemo(() => {
    if (!test || !attemptStartedAtMs) return null;
    // Exam ends strictly by duration from attempt start (no fixed schedule window).
    return attemptStartedAtMs + durationMs;
  }, [attemptStartedAtMs, durationMs, test]);
  const isAttemptActive = attemptStatus === "in_progress";
  const isAttemptSubmitted = attemptStatus === "submitted";

  const timeLeftSeconds = hardEndMs
    ? Math.max(0, Math.floor((hardEndMs - nowTick) / 1000))
    : 0;

  const currentQuestion = questions[currentIndex];
  const isCurrentMarkedForReview = Boolean(
    currentQuestion && markedForReview.includes(currentQuestion.id),
  );

  const requestRejoin = async () => {
    if (!uid || !testId) return;
    setRequestingRejoin(true);
    try {
      await requestRejoinApproval(testId, uid);
      setRejoinBlocked(true);
    } catch (e) {
      console.error(e);
      alert("Could not request rejoin approval. Please contact admin.");
    } finally {
      setRequestingRejoin(false);
    }
  };

  const latestRejoinApprovalAvailable = (attempt: {
    rejoinApprovedAt?: string;
    rejoinApprovalUsedAt?: string;
  }) => {
    if (!attempt.rejoinApprovedAt) return false;
    if (!attempt.rejoinApprovalUsedAt) return true;
    return attempt.rejoinApprovedAt > attempt.rejoinApprovalUsedAt;
  };

  const questionIdOrder = useMemo(
    () => questions.map((q) => q.id),
    [questions],
  );

  const answeredCount = useMemo(() => {
    return questionIdOrder.reduce(
      (acc, qid) => (answers[qid] != null ? acc + 1 : acc),
      0,
    );
  }, [answers, questionIdOrder]);

  const reviewCount = useMemo(
    () => markedForReview.length,
    [markedForReview.length],
  );
  const markedWithoutAnswerCount = useMemo(() => {
    return markedForReview.reduce(
      (acc, qid) => (answers[qid] == null ? acc + 1 : acc),
      0,
    );
  }, [answers, markedForReview]);

  const notVisitedCount = useMemo(() => {
    const visitedCount = Object.keys(visited).length;
    return Math.max(0, questions.length - visitedCount);
  }, [questions.length, visited]);

  const paletteStatus = useMemo(() => {
    const statusById: Record<
      string,
      | "not_visited"
      | "not_answered"
      | "answered"
      | "marked_for_review"
      | "answered_marked"
    > = {};

    questionIdOrder.forEach((qid) => {
      const isVisited = !!visited[qid];
      const hasAnswer = answers[qid] != null;
      const isMarked = markedForReview.includes(qid);
      if (!isVisited) statusById[qid] = "not_visited";
      else if (isMarked && hasAnswer) statusById[qid] = "answered_marked";
      else if (isMarked) statusById[qid] = "marked_for_review";
      else statusById[qid] = hasAnswer ? "answered" : "not_answered";
    });

    return statusById;
  }, [answers, markedForReview, questionIdOrder, visited]);

  const currentPart = useMemo(() => {
    if (test?.partsMode !== "multi" || !test.parts?.length || !currentQuestion)
      return null;
    return test.parts.find((p) => p.id === currentQuestion.partId) || null;
  }, [test, currentQuestion]);

  const partGroups = useMemo(() => {
    if (test?.partsMode !== "multi" || !test.parts?.length) return null;
    const groups = test.parts
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((part) => ({
        part,
        items: [] as { q: ExamQuestionPublic; idx: number }[],
      }));
    const groupById = new Map(groups.map((g) => [g.part.id, g]));
    const orphan: { q: ExamQuestionPublic; idx: number }[] = [];
    questions.forEach((q, idx) => {
      const g = q.partId ? groupById.get(q.partId) : undefined;
      if (g) g.items.push({ q, idx });
      else orphan.push({ q, idx });
    });
    return { groups, orphan };
  }, [test, questions]);

  const renderPaletteButton = (q: ExamQuestionPublic, idx: number) => {
    const st = paletteStatus[q.id];
    const isCurrent = idx === currentIndex;
    const base =
      st === "answered"
        ? "bg-emerald-600 text-white border-emerald-600"
        : st === "answered_marked"
          ? "bg-violet-600 text-white border-violet-600"
          : st === "marked_for_review"
            ? "bg-violet-600 text-white border-violet-600"
            : st === "not_answered"
              ? "bg-red-600 text-white border-red-600"
              : "bg-slate-100 text-slate-900 border-slate-300";

    return (
      <button
        key={q.id}
        className={cn(
          "relative h-9 rounded-lg border text-xs font-semibold transition-all",
          base,
          isCurrent &&
            st === "not_answered" &&
            "ring-2 ring-red-800 ring-offset-2",
          isCurrent &&
            st !== "not_answered" &&
            "ring-2 ring-indigo-400 ring-offset-2",
          st === "not_visited" && "hover:bg-slate-50",
        )}
        onClick={() => goToQuestion(idx)}
      >
        {st === "answered_marked" ? (
          <span
            className="absolute -right-1.5 -top-1.5 h-4 w-4 rounded-full border-2 border-white bg-emerald-500 shadow-sm ring-1 ring-emerald-700/20"
            title="Answered and marked for review"
          />
        ) : null}
        {idx + 1}
      </button>
    );
  };

  useEffect(() => {
    if (!uid || !testId) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setTestLoadError(null);
      try {
        const [t, existingAttempt] = await Promise.all([
          getExamTest(testId),
          getAttempt(testId, uid),
        ]);
        if (!t) {
          if (!cancelled) setTest(null);
          return;
        }
        if (cancelled) return;

        setTest(t);

        // If the student already started this test (in_progress), bypass password & instruction screens
        // so they instantly resume the test and timer without re-entering password or reading instructions again.
        if (existingAttempt && existingAttempt.status === "in_progress") {
          localStorage.setItem(pwSessionKey, "1");
          localStorage.setItem(instructionsSessionKey, "1");
          localStorage.setItem(examSessionKey, "1");
          setPwVerified(true);
          setInstructionsOk(true);
        } else {
          // Guest participants already verified the passcode at join time — always let them through.
          const guestOk = isGuestParticipant;
          const alreadyOk = localStorage.getItem(pwSessionKey) === "1";
          setPwVerified(!t.accessPasswordHash || alreadyOk || guestOk);
          if (guestOk) localStorage.setItem(pwSessionKey, "1");
        }
      } catch (e: any) {
        console.error(e);
        if (!cancelled) {
          setTestLoadError(
            e?.message ||
              "Could not connect to load this exam. Check your internet connection and try again.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [isGuestParticipant, pwSessionKey, testId, testReloadKey, uid]);

  // Eagerly pre-fetch questions as soon as testId + uid are available.
  // This runs while the student is still on the instructions / password screen,
  // so by the time they click "Continue to test" the questions are already in memory.
  useEffect(() => {
    if (!testId || !uid) return;
    if (prefetchedForTestId.current === testId && prefetchedQsRef.current)
      return;

    // Fast path: sessionStorage lets us skip the network entirely on refresh / rejoin
    try {
      const raw = sessionStorage.getItem(`exam_qs:${testId}`);
      if (raw) {
        const qs: ExamQuestionPublic[] = JSON.parse(raw);
        if (Array.isArray(qs) && qs.length > 0) {
          prefetchedQsRef.current = qs;
          prefetchedForTestId.current = testId;
          preloadAllImages(qs.map((q) => q.imageUrl));
          return;
        }
      }
    } catch {}

    // Background Firestore fetch — errors are silently swallowed;
    // the main effect retries if the prefetch didn't complete in time.
    let cancelled = false;
    listPublicQuestions(testId)
      .then((qs) => {
        if (cancelled || !qs.length) return;
        prefetchedQsRef.current = qs;
        prefetchedForTestId.current = testId;
        preloadAllImages(qs.map((q) => q.imageUrl));
        try {
          sessionStorage.setItem(`exam_qs:${testId}`, JSON.stringify(qs));
        } catch {}
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [testId, uid]);

  useEffect(() => {
    if (!uid || !testId) return;
    if (!test) return;
    if (test.accessPasswordHash && !pwVerified) return;
    if (!instructionsOk) return;
    let cancelled = false;

    // A flaky connection often fails the first read and succeeds a moment later.
    const fetchQuestionsWithRetry = async () => {
      let lastError: unknown;
      for (let i = 0; i < 3; i++) {
        try {
          return await listPublicQuestions(testId);
        } catch (e) {
          lastError = e;
          if (cancelled) throw e;
          await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
        }
      }
      throw lastError;
    };

    const loadQuestionsAndAttempt = async () => {
      setLoading(true);
      setQuestionsLoadError(null);
      try {
        // Run questions + attempt fetch in parallel.
        // If prefetch already completed (questions were loaded during instructions screen),
        // the questions promise resolves instantly from memory.
        const [rawQs, attempt] = await Promise.all([
          prefetchedQsRef.current && prefetchedForTestId.current === testId
            ? Promise.resolve(prefetchedQsRef.current)
            : fetchQuestionsWithRetry(),
          getAttempt(testId, uid),
        ]);
        if (cancelled) return;

        // Never start (or show) an attempt with no questions — that was the blank
        // "Questions: 0" screen. Show a retry instead.
        if (!rawQs.length) {
          throw new Error(
            "No questions could be loaded for this test. Please try again in a moment.",
          );
        }

        const isLiveActiveSession = Boolean(
          liveSession &&
          liveSession.status === "active" &&
          liveSession.startedAt,
        );
        // Server times on both sides, matching the security rule for a restart.
        const attemptStartMs = (attempt as any)?.startedAtServer?.toMillis?.();
        const sessionStartMs = liveSession?.startedAtServer?.toMillis?.();
        const isStaleAttemptFromPreviousRun = Boolean(
          isLiveActiveSession &&
          attemptStartMs != null &&
          sessionStartMs != null &&
          attemptStartMs < sessionStartMs,
        );

        if (!attempt || isStaleAttemptFromPreviousRun) {
          // Only an admin-run live session may bypass the scheduled window.
          const isLiveActive = Boolean(
            liveSession && liveSession.status === "active",
          );
          if (!canStartNewExamAttempt(test, Date.now(), isLiveActive)) {
            setClosedForNewAttempts(true);
            setQuestions(rawQs);
            return;
          }
          setClosedForNewAttempts(false);

          // Apply per-student shuffle for new attempts when the flag is set.
          const shouldShuffle = test.settings?.randomizeQuestionOrder === true;
          const qs = shouldShuffle ? shuffleArray(rawQs) : rawQs;

          const startMs = Date.now();
          const hardEnd = new Date(
            startMs + (test.durationMinutes || 0) * 60 * 1000,
          ).toISOString();
          await startAttempt({
            testId,
            uid,
            batchId: test.batchId,
            studentRecordId: user?.studentRecordId,
            participantName: isGuestParticipant ? user?.name : undefined,
            participantEmail: isGuestParticipant ? user?.email : undefined,
            isGuest: isGuestParticipant,
            questionIds: qs.map((q) => q.id),
            hardEndAt: hardEnd,
            liveSessionId: isStaleAttemptFromPreviousRun
              ? liveSession!.id
              : undefined,
          });
          localStorage.removeItem(`exam_answers:${testId}:${uid}`);
          localStorage.setItem(examSessionKey, "1");
          setAttemptStartedAtIso(new Date().toISOString());
          setAttemptStatus("in_progress");
          setQuestions(qs);
          const freshAnswers: Record<string, number | null> = {};
          qs.forEach((q) => (freshAnswers[q.id] = null));
          setAnswers(freshAnswers);
          setMarkedForReview([]);
          setVisited(qs.length ? { [qs[0].id]: true } : {});
        } else {
          // In-progress or submitted attempt exists in Firestore.
          // Allow the student to freely rejoin and resume their in-progress exam.
          // The countdown timer automatically computes remaining time from the original startedAt + duration.
          localStorage.setItem(examSessionKey, "1");
          localStorage.setItem(instructionsSessionKey, "1");
          setRejoinBlocked(false);
          setClosedForNewAttempts(false);
          setAttemptStartedAtIso(attempt.startedAt);
          setAttemptStatus(attempt.status);
          setAttemptSubmittedAtIso(attempt.submittedAt || null);

          // Restore answers: merge Firestore saved answers with any local cache
          let mergedAnswers = { ...(attempt.answers || {}) };
          try {
            const localSaved = localStorage.getItem(
              `exam_answers:${testId}:${uid}`,
            );
            if (localSaved) {
              const parsed = JSON.parse(localSaved);
              if (parsed && typeof parsed === "object") {
                mergedAnswers = { ...mergedAnswers, ...parsed };
              }
            }
          } catch {}
          setAnswers(mergedAnswers);
          setMarkedForReview(attempt.markedForReview || []);

          // Restore the exact question order the student saw when they first started.
          // If the attempt has a persisted questionIds array, sort by that order;
          // otherwise fall back to the default upload order (rawQs).
          let qs = rawQs;
          if (attempt.questionIds?.length) {
            const posMap = new Map(
              attempt.questionIds.map((qid, i) => [qid, i]),
            );
            qs = [...rawQs].sort(
              (a, b) =>
                (posMap.get(a.id) ?? rawQs.length) -
                (posMap.get(b.id) ?? rawQs.length),
            );
          }
          setQuestions(qs);

          const v: Record<string, true> = {};
          qs.forEach((q) => {
            if (attempt.answers?.[q.id] != null) v[q.id] = true;
          });
          (attempt.markedForReview || []).forEach((qid) => {
            v[qid] = true;
          });
          if (qs[0]?.id) v[qs[0].id] = true;
          setVisited(v);
          if (
            attempt.status === "submitted" &&
            attempt.score != null &&
            attempt.maxScore != null
          ) {
            setScore({ score: attempt.score, maxScore: attempt.maxScore });
          }
        }
      } catch (e) {
        console.error("Loading questions/attempt failed", e);
        if (!cancelled) {
          setQuestionsLoadError(
            e instanceof Error && e.message
              ? e.message
              : "Could not load the test. Check your internet connection and try again.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadQuestionsAndAttempt();
    return () => {
      cancelled = true;
    };
  }, [
    pwVerified,
    instructionsOk,
    test,
    testId,
    uid,
    user?.batchId,
    isGuestParticipant,
    user?.email,
    user?.name,
    user?.studentRecordId,
    examSessionKey,
    questionsReloadKey,
  ]);

  // Keep images downloading in the order this student will see them.
  useEffect(() => {
    preloadAllImages(questions.map((q) => q.imageUrl));
  }, [questions]);

  useEffect(() => {
    preloadNow(
      [currentIndex, currentIndex + 1, currentIndex + 2, currentIndex - 1].map(
        (i) => questions[i]?.imageUrl,
      ),
    );
  }, [currentIndex, questions]);

  // Mark current question as visited whenever you navigate.
  useEffect(() => {
    const qid = questions[currentIndex]?.id;
    if (!qid) return;
    setVisited((prev) => (prev[qid] ? prev : { ...prev, [qid]: true }));
  }, [currentIndex, questions]);

  // Periodic autosave (every 10s, debounced by latest state)
  useEffect(() => {
    if (!uid || !testId) return;
    if (!isAttemptActive) return;

    if (autosaveTimer.current) window.clearInterval(autosaveTimer.current);
    autosaveTimer.current = window.setInterval(async () => {
      try {
        setSaving(true);
        await withTimeout(
          saveAttemptProgress({ testId, uid, answers, markedForReview }),
          8_000,
        );
      } catch (e) {
        console.error("Autosave failed", e);
      } finally {
        setSaving(false);
      }
    }, 10_000);

    return () => {
      if (autosaveTimer.current) window.clearInterval(autosaveTimer.current);
      autosaveTimer.current = null;
    };
  }, [answers, isAttemptActive, markedForReview, testId, uid]);

  // Lock navigation while exam is active (best-effort on web).
  useEffect(() => {
    if (!isAttemptActive) return;
    const beforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    const onPopState = () => {
      window.history.pushState(null, "", window.location.href);
    };
    window.history.pushState(null, "", window.location.href);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("popstate", onPopState);
    };
  }, [isAttemptActive]);

  // Prevent screen from sleeping during an active exam.
  // Re-acquires the lock on visibilitychange because the browser releases it when the page is hidden.
  useEffect(() => {
    if (!isAttemptActive) return;
    let wakeLock: WakeLockSentinel | null = null;
    const acquire = async () => {
      try {
        if ("wakeLock" in navigator) {
          wakeLock = await (navigator as any).wakeLock.request("screen");
        }
      } catch {
        // Not supported or permission denied — silent fail.
      }
    };
    void acquire();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      wakeLock?.release().catch(() => {});
    };
  }, [isAttemptActive]);

  // Real-time listener: detect if admin has paused this student's attempt.
  useEffect(() => {
    if (!uid || !testId || !isAttemptActive) return;
    const unsub = subscribeToTest(testId, (data) => {
      const paused =
        Array.isArray(data.pausedUids) && data.pausedUids.includes(uid);
      setIsPaused(paused);
    });
    return unsub;
  }, [uid, testId, isAttemptActive]);

  // Phone-camera monitoring (KA Learning app). Enrolled students only: guests
  // have no app login, so the requirement never applies to them.
  const monitoringMode =
    test && !isGuestParticipant
      ? getEffectiveExamSettings(test).mobileMonitoring
      : "off";
  const monitoringRequired = monitoringMode === "required";
  // "Laptop CBT Access Only": phones and tablets cannot open the test.
  const laptopBlocked = Boolean(
    test && getEffectiveExamSettings(test).laptopOnly && isPhoneOrTablet(),
  );
  const monitor = useMonitorLink({
    testId,
    uid,
    studentName: user?.name || "Student",
    batchId: user?.batchId,
    enabled: monitoringMode !== "off" && Boolean(uid && testId),
  });
  // While required monitoring is not "alive", the running test is paused and
  // locked. Answers stay saved (autosave + local copy); it resumes by itself.
  const monitorPaused =
    monitoringRequired && isAttemptActive && monitor.link !== "alive";

  // The test is over: tell the phone so it can close its camera and the app.
  useEffect(() => {
    if (monitoringMode === "off" || !isAttemptSubmitted || !uid || !testId) return;
    void endMonitorSession(testId, uid);
  }, [monitoringMode, isAttemptSubmitted, uid, testId]);

  const handleSelect = (optionIndex: number) => {
    if (!currentQuestion) return;
    if (!isAttemptActive) return;
    setAnswers((prev) => {
      const next = { ...prev, [currentQuestion.id]: optionIndex };
      try {
        localStorage.setItem(
          `exam_answers:${testId}:${uid}`,
          JSON.stringify(next),
        );
      } catch {}
      return next;
    });
  };

  const handleClear = () => {
    if (!currentQuestion) return;
    if (!isAttemptActive) return;
    setAnswers((prev) => {
      const next = { ...prev, [currentQuestion.id]: null };
      try {
        localStorage.setItem(
          `exam_answers:${testId}:${uid}`,
          JSON.stringify(next),
        );
      } catch {}
      return next;
    });
  };

  const toggleMarkForReview = () => {
    if (!currentQuestion) return;
    if (!isAttemptActive) return;
    setMarkedForReview((prev) => {
      const has = prev.includes(currentQuestion.id);
      return has
        ? prev.filter((id) => id !== currentQuestion.id)
        : [...prev, currentQuestion.id];
    });
  };

  // Switch at once; the image frame shows its own loader if a figure is still
  // on the way (it is normally preloaded already).
  const goToQuestion = (index: number) => {
    setCurrentIndex(clamp(index, 0, questions.length - 1));
  };
  const goNext = () => goToQuestion(currentIndex + 1);
  const goPrev = () => goToQuestion(currentIndex - 1);

  const handleManualSave = async () => {
    if (!uid || !testId) return;
    try {
      setSaving(true);
      // 8-second wall-clock timeout: if Firestore hangs on a bad connection, the
      // UI isn't frozen forever — the spinner clears and the student can still navigate.
      await withTimeout(
        saveAttemptProgress({ testId, uid, answers, markedForReview }),
        8_000,
      );
    } catch (e) {
      // Firestore keeps the write queued and retries it, and answers are already in
      // localStorage — so warn without blocking the student (a modal alert here
      // fired on every question for students on slow connections).
      console.error("Manual save failed", e);
      toast.warning(
        "Slow connection — your answers are saved on this device and will sync automatically. Keep going.",
        { id: "exam-save-slow" },
      );
    } finally {
      setSaving(false);
    }
  };

  const autoSubmittedHandled = useRef(false);

  const handleSubmit = async (forcedByAdmin = false) => {
    if (!uid || !testId) return;
    if (!test) return;
    if (!isAttemptActive) return;
    if ((!forcedByAdmin && (!hardEndMs || Date.now() < hardEndMs)) || submitting) return;

    try {
      setSubmitting(true);
      setSaving(true);
      // Keeps a copy in Firestore in case scoring fails. The rules refuse it
      // long after time-up; the server then scores what was saved in time.
      await withTimeout(
        saveAttemptProgress({ testId, uid, answers, markedForReview }),
        8_000,
      ).catch((e) => console.warn("Final save failed", e));
      const result = await submitExamAttemptOnServer({
        testId,
        answers,
        liveSessionId: liveSession?.id,
      });
      localStorage.removeItem(examSessionKey);
      localStorage.removeItem(`exam_answers:${testId}:${uid}`);
      setAttemptStatus("submitted");
      setAttemptSubmittedAtIso(result.submittedAt || new Date().toISOString());
      setScore({ score: result.score, maxScore: result.maxScore });
      navigate(`/student/tests/${testId}/result`, {
        replace: true,
        state: { allowPdfDownload: true },
      });
    } catch (e) {
      console.error("Submit failed", e);
      toast.error("Submission failed. Retrying in 5 seconds...", {
        id: "submit-retry",
      });
      setTimeout(() => {
        autoSubmittedHandled.current = false;
        forceSubmittedHandled.current = false;
      }, 5000);
    } finally {
      setSubmitting(false);
      setSaving(false);
    }
  };

  submitRef.current = handleSubmit;

  // Automatically submit exam when the timer finishes.
  useEffect(() => {
    if (!isAttemptActive || !hardEndMs || submitting || autoSubmittedHandled.current) return;
    if (nowTick >= hardEndMs || timeLeftSeconds <= 0) {
      autoSubmittedHandled.current = true;
      toast.info("Time is up! Submitting your test automatically...", {
        id: "auto-submit-timeup",
      });
      void handleSubmit(true);
    }
  }, [isAttemptActive, hardEndMs, nowTick, submitting, timeLeftSeconds]);

  // The server decides whether this student may see the correct answers yet.
  useEffect(() => {
    if (!testId || !isAttemptSubmitted) return;
    let cancelled = false;
    void getReleasedAnswerKeys(testId).then((release) => {
      if (!cancelled) setCorrectKeys(release.keys);
    });
    return () => {
      cancelled = true;
    };
  }, [isAttemptSubmitted, testId]);

  const showAnswers = isAttemptSubmitted && Boolean(correctKeys);

  const correctIndexById = useMemo(() => {
    if (!correctKeys) return new Map<string, number>();
    return new Map(correctKeys.map((k) => [k.id, k.correctIndex]));
  }, [correctKeys]);

  if (!user) return null;

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="flex items-center gap-2 text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading exam...
        </div>
      </div>
    );
  }

  if (testLoadError) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 space-y-4 text-center">
            <XCircle className="w-10 h-10 text-red-500 mx-auto" />
            <div>
              <div className="text-lg font-semibold text-slate-900">
                Couldn&apos;t load the exam
              </div>
              <p className="text-sm text-slate-600 mt-2">{testLoadError}</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button
                className="bg-indigo-600 hover:bg-indigo-700"
                onClick={() => setTestReloadKey((k) => k + 1)}
              >
                Retry
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate("/student/tests")}
              >
                Back to schedule
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!test) {
    return (
      <Alert variant="destructive">
        <XCircle className="h-4 w-4" />
        <AlertTitle>Exam not found</AlertTitle>
        <AlertDescription>
          This exam does not exist or you don&apos;t have access.
        </AlertDescription>
      </Alert>
    );
  }

  // Guests already verified the passcode at join time; isGuestParticipant already checks guestExamTestId.
  const canAccessAsGuest = isGuestParticipant;

  const enrolledBatches = user.batchIds?.length
    ? user.batchIds
    : user.batchId
      ? [user.batchId]
      : [];

  const canAccessAsEnrolled =
    !isGuestParticipant &&
    enrolledBatches.length > 0 &&
    enrolledBatches.some((bid) => examIncludesBatch(test, bid)) &&
    enrolledStudentsCanAccessTest(test);

  if (!canAccessAsGuest && !canAccessAsEnrolled) {
    return (
      <Alert variant="destructive">
        <XCircle className="h-4 w-4" />
        <AlertTitle>Access denied</AlertTitle>
        <AlertDescription>
          This exam is not available for your batch. If you have a passcode, use{" "}
          <a href="/student/join-test" className="underline font-medium">
            Join with passcode
          </a>
          .
        </AlertDescription>
      </Alert>
    );
  }

  if (rejoinBlocked) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 space-y-4 text-center">
            <Clock className="w-10 h-10 text-amber-500 mx-auto" />
            <div>
              <div className="text-lg font-semibold text-slate-900">
                Rejoin approval required
              </div>
              <p className="text-sm text-slate-600 mt-2">
                You already started this test. To continue from a new session,
                admin approval is required. Your rejoin request has been sent.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button
                className="bg-indigo-600 hover:bg-indigo-700"
                onClick={() => void requestRejoin()}
                disabled={requestingRejoin}
              >
                {requestingRejoin ? "Requesting..." : "Request Again"}
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate("/student/tests")}
              >
                Back to schedule
              </Button>
            </div>
            <p className="text-xs text-slate-500">
              After admin approves, open this test again to continue.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (waitingForStart) {
    const start = new Date(test.startAt);
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 space-y-4 text-center">
            <Clock className="w-10 h-10 text-indigo-500 mx-auto" />
            <div>
              <div className="text-lg font-semibold text-slate-900">
                Test has not started yet
              </div>
              <p className="text-sm text-slate-600 mt-2">
                This test opens at{" "}
                <strong>
                  {start.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </strong>{" "}
                on {start.toLocaleDateString()}. Keep this page open — it will
                start automatically at the scheduled time.
              </p>
            </div>
            <Button
              variant="outline"
              onClick={() => navigate("/student/tests")}
            >
              Back to schedule
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (closedForNewAttempts && !attemptStatus) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 space-y-4 text-center">
            <XCircle className="w-10 h-10 text-slate-400 mx-auto" />
            <div>
              <div className="text-lg font-semibold text-slate-900">
                Test closed
              </div>
              <p className="text-sm text-slate-600 mt-2">
                This test is no longer accepting new attempts. If you already
                submitted, your result was shown when you finished — download
                the PDF from that screen only.
              </p>
            </div>
            <Button
              variant="outline"
              onClick={() => navigate("/student/tests")}
            >
              Back to schedule
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (questionsLoadError) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 space-y-4 text-center">
            <XCircle className="w-10 h-10 text-red-500 mx-auto" />
            <div>
              <div className="text-lg font-semibold text-slate-900">
                Couldn&apos;t load the test
              </div>
              <p className="text-sm text-slate-600 mt-2">{questionsLoadError}</p>
              <p className="text-xs text-slate-500 mt-2">
                Your timer and any saved answers are safe. If this keeps happening,
                switch network (mobile hotspot) or pause antivirus web protection.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button
                className="bg-indigo-600 hover:bg-indigo-700"
                onClick={() => {
                  try {
                    sessionStorage.removeItem(`exam_qs:${testId}`);
                  } catch {}
                  prefetchedQsRef.current = null;
                  prefetchedForTestId.current = "";
                  setQuestionsReloadKey((k) => k + 1);
                }}
              >
                Retry
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate("/student/tests")}
              >
                Back to schedule
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (test.accessPasswordHash && !pwVerified) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 space-y-4">
            <div>
              <div className="text-lg font-semibold text-slate-900">
                Enter test password
              </div>
              <div className="text-sm text-slate-600 mt-1">
                This exam is password protected. Ask your admin/trainer for the
                password.
              </div>
            </div>

            <div className="space-y-2">
              <Label>Password</Label>
              <Input
                type="password"
                value={pwInput}
                onChange={(e) => {
                  setPwInput(e.target.value);
                  setPwError(null);
                }}
                placeholder="Password"
              />
              {pwError ? (
                <div className="text-sm text-rose-600">{pwError}</div>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              <Button
                className="bg-indigo-600 hover:bg-indigo-700"
                disabled={pwChecking || !pwInput.trim()}
                onClick={async () => {
                  if (!test.accessPasswordHash) {
                    setPwVerified(true);
                    return;
                  }
                  try {
                    setPwChecking(true);
                    const h = await sha256Base64(pwInput.trim());
                    if (h !== test.accessPasswordHash) {
                      setPwError("Wrong password. Try again.");
                      return;
                    }
                    localStorage.setItem(pwSessionKey, "1");
                    setPwVerified(true);
                  } catch (e) {
                    console.error(e);
                    setPwError("Could not verify password. Please try again.");
                  } finally {
                    setPwChecking(false);
                  }
                }}
              >
                {pwChecking ? "Checking..." : "Continue"}
              </Button>
              <Button variant="outline" onClick={handleExit}>
                Back
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (laptopBlocked && !isAttemptSubmitted) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 space-y-3 text-center">
            <ShieldAlert className="w-10 h-10 text-amber-500 mx-auto" />
            <div className="text-lg font-semibold text-slate-900">
              Open this test on a laptop or desktop
            </div>
            <p className="text-sm text-slate-600">
              This test can only be attended on a laptop / desktop computer. Open
              this page there, and use the KA Learning app on your phone for
              camera monitoring if your test requires it.
            </p>
            <Button variant="outline" onClick={handleExit}>
              Back to tests
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!instructionsOk && !isAttemptSubmitted) {
    const tamilFriendlyFont =
      'font-["Noto_Sans_Tamil","Nirmala_UI","Latha","Hind_Madurai","Inter",system-ui,sans-serif]';
    const instructionPages = [
      instruction1,
      instruction2,
      instruction3,
      instruction4,
      instruction5,
      instruction6,
      instruction7,
      instruction8,
      instruction9,
    ];

    return (
      <div
        className={cn("min-h-screen bg-slate-50 p-4 sm:p-6", tamilFriendlyFont)}
      >
        <div className="mx-auto w-full max-w-5xl">
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="px-5 py-2 sm:px-8 sm:py-3 bg-white border-b border-slate-200">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 border border-indigo-100">
                    Pre-test checklist
                  </div>
                  <h1 className="mt-1 text-lg sm:text-xl font-semibold tracking-tight text-slate-900 truncate">
                    Instructions before you start
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-600 max-w-2xl">
                    Read the official CBT instructions and the platform
                    guidelines. You can start the test only after you confirm
                    you’ve read them.
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="border-slate-300"
                  onClick={handleExit}
                >
                  Back
                </Button>
              </div>
            </div>

            <div className="px-5 py-5 sm:px-8 sm:py-7 space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="max-h-[52vh] overflow-y-auto">
                  <div className="p-4 sm:p-5 space-y-4">
                    <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900">
                            TNPSC CBT Instructions (Scanned)
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">
                            Official instructions pages (Tamil + English)
                          </div>
                        </div>
                        <Badge className="bg-indigo-600 text-white">
                          Official
                        </Badge>
                      </div>
                      <div className="mt-4 space-y-3">
                        {instructionPages.map((src, idx) => (
                          <div
                            key={src}
                            className="rounded-lg border border-slate-200 bg-white overflow-hidden"
                          >
                            <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                              <span className="text-xs font-semibold text-slate-700">
                                Page {idx + 1} / {instructionPages.length}
                              </span>
                            </div>
                            <img
                              src={src}
                              alt={`TNPSC CBT instructions page ${idx + 1}`}
                              className="w-full h-auto object-contain bg-white"
                              loading="lazy"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-violet-100 bg-violet-50/40 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900">
                            Important Instructions (Our platform)
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">
                            How to use Save/Mark properly
                          </div>
                        </div>
                        <Badge className="bg-violet-600 text-white">
                          Platform
                        </Badge>
                      </div>
                      <pre
                        className={cn(
                          "mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-900",
                          tamilFriendlyFont,
                        )}
                      >
                        {PLATFORM_INSTRUCTIONS_TEXT.trim()}
                      </pre>
                    </div>
                  </div>
                </div>
              </div>

              {monitoringMode !== "off" && (
                <MobileMonitorPanel
                  link={monitor.link}
                  session={monitor.session}
                  required={monitoringRequired}
                  error={monitor.error}
                />
              )}

              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <label className="flex items-start gap-3 text-sm text-slate-700 select-none">
                    <Checkbox
                      checked={instructionsChecked}
                      onCheckedChange={(v) =>
                        setInstructionsChecked(v === true)
                      }
                    />
                    <span>
                      I have read and understood the instructions. I agree to
                      follow them during the examination.
                    </span>
                  </label>

                  <Button
                    className="bg-indigo-600 hover:bg-indigo-700"
                    disabled={
                      !instructionsChecked ||
                      (monitoringRequired && monitor.link !== "alive")
                    }
                    onClick={() => {
                      localStorage.setItem(instructionsSessionKey, "1");
                      setInstructionsOk(true);
                    }}
                  >
                    {monitoringRequired && monitor.link !== "alive"
                      ? "Connect your phone to continue"
                      : "Continue to test"}
                  </Button>
                </div>
                <div className="mt-3 text-xs text-slate-500">
                  Tip: If you get disconnected, wait for the page to
                  recover—avoid refresh during the exam.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (monitorPaused && !isPaused) {
    const connecting = monitor.link === "connecting" || monitor.link === "loading";
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 space-y-4 text-center">
            <Smartphone className="w-10 h-10 text-amber-500 mx-auto" />
            <div>
              <div className="text-lg font-semibold text-slate-900">
                {connecting ? "Verifying phone camera…" : "Test paused — phone disconnected"}
              </div>
              <p className="text-sm text-slate-600 mt-2">
                {connecting
                  ? "Checking that your phone camera is live."
                  : "Your phone camera stopped reporting. Open the KA Learning app, keep it open with the camera ON, and scan the code below if asked. The test resumes automatically once your phone is verified."}
              </p>
            </div>
            {!connecting && (
              <MobileMonitorPanel
                link={monitor.link}
                session={monitor.session}
                required
                error={monitor.error}
              />
            )}
            <p className="text-xs text-slate-500">
              Your answers are saved. The test timer keeps running. Do not close this tab.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isPaused && isAttemptActive) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 space-y-4 text-center">
            <Pause className="w-10 h-10 text-amber-500 mx-auto" />
            <div>
              <div className="text-lg font-semibold text-slate-900">
                Exam paused
              </div>
              <p className="text-sm text-slate-600 mt-2">
                Your exam has been temporarily paused by the administrator.
                Please wait — it will resume automatically.
              </p>
            </div>
            <p className="text-xs text-slate-500">
              Your answers are saved. Do not close this tab.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const batchLabel = formatExamBatchLabel(test, batches);
  const durationLabel = formatTimeLeft((test.durationMinutes || 0) * 60);
  const timerUrgent = timeLeftSeconds <= 60 && !isAttemptSubmitted;

  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden bg-gradient-to-b from-slate-100 to-slate-50">
      {/* LIVE PROCTOR ANNOUNCEMENT TICKER BANNER */}
      {liveSession?.announcement ? (
        <div className="bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 px-4 py-2 text-slate-950 shadow-md flex items-center justify-between text-xs sm:text-sm font-semibold border-b border-amber-600/30 animate-pulse">
          <div className="flex items-center gap-2 truncate">
            <Megaphone className="h-4 w-4 shrink-0 text-slate-950" />
            <span>PROCTOR ANNOUNCEMENT:</span>
            <span className="font-bold text-slate-900">
              {liveSession.announcement}
            </span>
          </div>
          <Badge className="bg-slate-950 text-amber-300 hover:bg-slate-900 text-[10px] shrink-0">
            LIVE
          </Badge>
        </div>
      ) : null}

      <div className="shrink-0 px-3 pt-2 md:px-5 md:pt-3">
        <header className="rounded-xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
          <div
            className="h-0.5 bg-gradient-to-r from-indigo-600 via-violet-500 to-indigo-500"
            aria-hidden
          />
          <div className="px-3 py-2 sm:px-4 sm:py-2.5">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0">
                <img
                  src={bannerImage}
                  alt="Karthikeyan Analysis"
                  className="block h-8 w-auto max-w-[150px] sm:max-w-[190px] object-contain object-left"
                />
              </div>
              <div
                className="hidden sm:block w-px h-8 bg-slate-200 shrink-0"
                aria-hidden
              />
              <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <h1 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight truncate max-w-[120px] sm:max-w-none">
                  {test.title}
                </h1>
                <Badge
                  variant="outline"
                  className="text-[10px] px-1.5 py-0 h-5 font-medium border-slate-300 bg-white"
                >
                  {test.subject}
                </Badge>
                {isAttemptSubmitted ? (
                  <Badge className="text-[10px] px-1.5 py-0 h-5 bg-emerald-100 text-emerald-800">
                    Submitted
                  </Badge>
                ) : (
                  <Badge className="text-[10px] px-1.5 py-0 h-5 bg-indigo-100 text-indigo-800">
                    In progress
                  </Badge>
                )}
                <div className="hidden lg:flex items-center gap-1 w-full xl:w-auto">
                  <ExamMetaStat
                    icon={Layers}
                    label="Batch"
                    value={batchLabel}
                    wide
                    compact
                  />
                  <ExamMetaStat
                    icon={FileQuestion}
                    label="Questions"
                    value={String(questions.length)}
                    compact
                    emphasized
                  />
                  <ExamMetaStat
                    icon={Award}
                    label="Total marks"
                    value={String(test.totalMarks)}
                    compact
                    emphasized
                  />
                  <ExamMetaStat
                    icon={Timer}
                    label="Duration"
                    value={durationLabel}
                    compact
                    emphasized
                  />
                </div>
              </div>
              <div
                className={cn(
                  "shrink-0 flex items-center gap-1.5 rounded-md border px-2 py-1",
                  timerUrgent
                    ? "bg-red-50 border-red-300"
                    : "bg-white border-slate-200",
                )}
                aria-live="polite"
                aria-atomic="true"
              >
                <Clock
                  className={cn(
                    "w-3.5 h-3.5 shrink-0",
                    timerUrgent ? "text-red-600" : "text-slate-500",
                  )}
                />
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Left
                </span>
                <span
                  className={cn(
                    "text-base sm:text-lg font-black tabular-nums tracking-tight leading-none",
                    timerUrgent ? "text-red-700" : "text-slate-900",
                  )}
                >
                  {isAttemptSubmitted
                    ? "00:00"
                    : formatTimeLeft(timeLeftSeconds)}
                </span>
              </div>
            </div>
          </div>
        </header>
      </div>

      <div className="flex-1 min-h-0 px-3 pb-3 md:px-5 md:pb-4 pt-3">
        <div className="h-full grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-3 md:gap-4 min-h-0">
          <Card className="relative min-h-0 flex flex-col overflow-hidden shadow-md border-slate-200/90">
            {submitting && (
              <div
                className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-white/95 backdrop-blur-sm p-4 text-center"
                role="status"
                aria-live="polite"
              >
                <Loader2 className="h-10 w-10 animate-spin text-indigo-600 mb-3" />
                <h3 className="text-lg font-bold text-slate-900">
                  Submitting your test...
                </h3>
                <p className="text-sm text-slate-500 mt-1 max-w-sm">
                  Time is up. Please wait while your answers are being evaluated and recorded. Do not close or refresh this page.
                </p>
              </div>
            )}
            <CardContent className="p-0 flex flex-col min-h-0 flex-1">
              <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge className="bg-slate-900 text-white hover:bg-slate-900 px-2.5">
                    Q{currentIndex + 1}
                  </Badge>
                  <span className="text-sm text-slate-600">
                    Mark:{" "}
                    <span className="font-semibold text-slate-900">
                      {currentQuestion?.marks ?? 0}
                    </span>
                  </span>
                  {currentQuestion &&
                    markedForReview.includes(currentQuestion.id) && (
                      <Badge className="bg-violet-100 text-violet-800 border border-violet-200/80">
                        Marked
                      </Badge>
                    )}
                </div>
                <span className="text-xs text-slate-500 hidden sm:inline">
                  Scroll to view full question
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain scroll-smooth">
                <div className="p-4 flex flex-col gap-4">
                  {currentQuestion?.imageUrl ? (
                    <ExamQuestionImageFrame
                      src={currentQuestion.imageUrl}
                      alt={`Question ${currentIndex + 1} figure`}
                      questionNo={
                        currentQuestion.questionNo ?? currentIndex + 1
                      }
                      display="full"
                    />
                  ) : null}

                  {currentQuestion?.text?.trim() ? (
                    <div className="text-slate-900 text-base leading-relaxed whitespace-pre-wrap">
                      {currentQuestion.text}
                    </div>
                  ) : null}

                  <div
                    className="border-t border-slate-100 pt-3 flex flex-col gap-1"
                    role="radiogroup"
                    aria-label="Answer choices"
                  >
                    {currentQuestion?.options?.slice(0, 5).map((opt, idx) => {
                      const selected = answers[currentQuestion.id] === idx;
                      const correctIndex = correctIndexById.get(
                        currentQuestion.id,
                      );
                      const showCorrect = showAnswers && correctIndex != null;
                      const isCorrect = showCorrect && correctIndex === idx;
                      const isWrongSelected =
                        showCorrect && selected && correctIndex !== idx;
                      const letter = String.fromCharCode(65 + idx);
                      const label = (opt || "").trim() || letter;
                      const isLetterOnly = label.toUpperCase() === letter;
                      const radioFilled =
                        selected || isCorrect || isWrongSelected;

                      return (
                        <button
                          key={idx}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          title={label}
                          className={cn(
                            "w-full text-left py-2 px-2 sm:px-3 flex items-center gap-3 rounded-lg border transition-colors",
                            "hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-1",
                            !showCorrect && !selected && "border-transparent",
                            selected &&
                              !showCorrect &&
                              "border-indigo-200 bg-indigo-50/80",
                            isCorrect && "border-emerald-300 bg-emerald-50/80",
                            isWrongSelected && "border-red-300 bg-red-50/80",
                            !radioFilled && !showCorrect && "border-slate-100",
                          )}
                          onClick={() => handleSelect(idx)}
                          disabled={!isAttemptActive}
                        >
                          <span
                            className={cn(
                              "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 bg-white transition-colors",
                              isCorrect && "border-emerald-600",
                              isWrongSelected && "border-red-600",
                              selected && !showCorrect && "border-indigo-600",
                              !radioFilled && "border-slate-400",
                            )}
                            aria-hidden
                          >
                            {radioFilled ? (
                              <span
                                className={cn(
                                  "h-2.5 w-2.5 rounded-full",
                                  isCorrect && "bg-emerald-600",
                                  isWrongSelected && "bg-red-600",
                                  selected && !showCorrect && "bg-indigo-600",
                                )}
                              />
                            ) : null}
                          </span>
                          <span
                            className={cn(
                              "text-base font-bold shrink-0 tabular-nums",
                              selected && !showCorrect && "text-indigo-700",
                              isCorrect && "text-emerald-700",
                              isWrongSelected && "text-red-700",
                              !radioFilled && "text-slate-700",
                            )}
                          >
                            {letter}.
                          </span>
                          <span
                            className={cn(
                              "text-base leading-snug min-w-0 flex-1",
                              selected &&
                                !showCorrect &&
                                "font-medium text-indigo-900",
                              isCorrect && "font-medium text-emerald-900",
                              isWrongSelected && "font-medium text-red-900",
                              !radioFilled && "text-slate-900",
                              isLetterOnly && "sr-only",
                            )}
                          >
                            {label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {isAttemptSubmitted && score && (
                    <div className="mt-6">
                      <Alert className="border-emerald-200 bg-emerald-50">
                        <AlertTitle className="text-emerald-900">
                          Result
                        </AlertTitle>
                        <AlertDescription className="text-emerald-800">
                          Score:{" "}
                          <span className="font-semibold">{score.score}</span> /{" "}
                          <span className="font-semibold">
                            {score.maxScore}
                          </span>
                          {attemptSubmittedAtIso ? (
                            <span className="block mt-1 text-xs text-emerald-700">
                              Submitted at:{" "}
                              {new Date(attemptSubmittedAtIso).toLocaleString()}
                            </span>
                          ) : null}
                        </AlertDescription>
                      </Alert>
                    </div>
                  )}
                </div>
              </div>

              <div className="shrink-0 border-t border-slate-200 px-4 py-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    variant={isCurrentMarkedForReview ? "default" : "outline"}
                    size="sm"
                    className={cn(
                      isCurrentMarkedForReview &&
                        "bg-violet-600 hover:bg-violet-700 text-white border-violet-600",
                    )}
                    onClick={() => {
                      toggleMarkForReview();
                      if (currentIndex < questions.length - 1) goNext();
                    }}
                    disabled={!isAttemptActive}
                  >
                    <Flag
                      className={cn(
                        "w-4 h-4 mr-2",
                        isCurrentMarkedForReview && "fill-current",
                      )}
                    />
                    {isCurrentMarkedForReview
                      ? currentIndex === questions.length - 1
                        ? "Unmark"
                        : "Unmark & Next"
                      : currentIndex === questions.length - 1
                        ? "Mark for Review"
                        : "Mark for Review & Next"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleClear}
                    disabled={!isAttemptActive}
                  >
                    Clear Response
                  </Button>
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:justify-end">
                  {currentIndex < questions.length - 1 ? (
                    <Button
                      size="sm"
                      className="bg-blue-600 hover:bg-blue-700"
                      onClick={() => {
                        // Save in the background; don't make the student wait on the network.
                        void handleManualSave();
                        goNext();
                      }}
                      disabled={!isAttemptActive || submitting}
                    >
                      {saving ? (
                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                      ) : (
                        <Save className="w-4 h-4 mr-2" />
                      )}
                      Save &amp; Next
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      className="bg-blue-600 hover:bg-blue-700"
                      onClick={() => {
                        void handleManualSave();
                      }}
                      disabled={!isAttemptActive || submitting}
                    >
                      {saving ? (
                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                      ) : (
                        <Save className="w-4 h-4 mr-2" />
                      )}
                      Save
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="min-h-0 flex flex-col overflow-hidden">
            <CardContent className="p-4 flex flex-col min-h-0 flex-1 overflow-y-auto max-h-[calc(100vh-120px)] space-y-3 scroll-smooth">
              {/* ELEMENT 1: STUDENT LIVE PROCTORING CAMERA FEED WIDGET */}
              {liveSession && (
                <div className="shrink-0 rounded-xl border border-slate-800 bg-slate-950 p-2.5 shadow-md space-y-2 text-white">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[10px] font-bold tracking-wide uppercase text-emerald-400">
                      <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                      LIVE PROCTORING ACTIVE
                    </span>
                    <Badge
                      variant="outline"
                      className="text-[9px] text-slate-300 border-slate-700 bg-slate-900"
                    >
                      WEBCAM
                    </Badge>
                  </div>
                  <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center">
                    <ParticipantVideoTile
                      presence={{
                        id: myPresence?.uid || user?.id || "local",
                        name: myPresence?.name || user?.name || "Student",
                        role: "student",
                        sessionId: liveSession?.id || "",
                        updatedAt: new Date().toISOString(),
                      }}
                      partyTracks={partyTracks || (undefined as any)}
                      isLocal={true}
                      localVideoTrack$={camera.broadcastTrack$}
                    />
                  </div>
                </div>
              )}

              {/* ELEMENT 2: ADMIN LIVE VIDEO STREAM & INSTRUCTOR BROADCAST TILE */}
              {liveSession?.proctoringSettings?.enableAdminVideo && (
                <div className="shrink-0 rounded-xl border border-indigo-900/80 bg-slate-950 p-2.5 shadow-md space-y-2 text-white">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[10px] font-bold tracking-wide uppercase text-indigo-300">
                      <Video className="h-3.5 w-3.5 text-indigo-400" />
                      INSTRUCTOR STREAM
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAdminStream(!showAdminStream)}
                      className="text-[10px] text-indigo-300 underline font-medium hover:text-white"
                    >
                      {showAdminStream ? "Hide Stream" : "Show Stream"}
                    </button>
                  </div>

                  {showAdminStream && (
                    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-indigo-950/60 border border-indigo-900/50 flex items-center justify-center">
                      {proctorPresence ? (
                        <ParticipantVideoTile
                          presence={{
                            id: proctorPresence.uid || proctorPresence.id,
                            name: proctorPresence.name,
                            role:
                              proctorPresence.role === "cohost"
                                ? "co-host"
                                : proctorPresence.role === "admin"
                                  ? "host"
                                  : "student",
                            sessionId: liveSession?.id || "",
                            updatedAt:
                              proctorPresence.updatedAt ||
                              new Date().toISOString(),
                            videoTrack: (proctorPresence as any).videoTrack,
                            audioTrack: (proctorPresence as any).audioTrack,
                          }}
                          partyTracks={partyTracks || (undefined as any)}
                          isLocal={false}
                        />
                      ) : (
                        <div className="text-center p-2">
                          <Video className="h-6 w-6 text-indigo-400 mx-auto mb-1 animate-pulse" />
                          <p className="text-[11px] font-semibold text-indigo-200">
                            {liveSession.coHostName ||
                              liveSession.adminName ||
                              "Proctor / Instructor"}
                          </p>
                          <p className="text-[9px] text-indigo-300/80">
                            Live Video Broadcast Active
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="shrink-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs uppercase tracking-wide text-slate-500">
                      Candidate
                    </div>
                    <div
                      className="mt-1 text-sm font-semibold text-slate-900 truncate"
                      title={user.name}
                    >
                      {user.name || "Student"}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      {user.studentId ||
                        user.studentRecordId ||
                        "ID not available"}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                      <div className="rounded-md border border-slate-200 bg-white px-2 py-1">
                        Answered:{" "}
                        <span className="font-semibold text-slate-900">
                          {answeredCount}
                        </span>
                      </div>
                      <div className="rounded-md border border-slate-200 bg-white px-2 py-1">
                        Marked:{" "}
                        <span className="font-semibold text-slate-900">
                          {reviewCount}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div
                    className="relative w-[84px] h-[108px] rounded-sm border-[3px] border-slate-800 bg-white flex items-center justify-center overflow-hidden shadow-sm shrink-0"
                    title="Student photo"
                  >
                    {photoURL ? (
                      <StudentPhotoImage
                        photoURL={photoURL}
                        imgClassName="max-w-full max-h-full w-full h-full object-contain object-center"
                        fallback={
                          <span className="text-sm font-bold text-indigo-700 tabular-nums px-1 text-center select-none">
                            {initialsFromName(user.name || "Student")}
                          </span>
                        }
                      />
                    ) : (
                      <span className="text-sm font-bold text-indigo-700 tabular-nums px-1 text-center select-none">
                        {initialsFromName(user.name || "Student")}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex shrink-0 items-center justify-between">
                <div className="text-sm font-semibold text-slate-900">
                  Question Palette
                </div>
                <div className="text-xs text-slate-500">
                  {answeredCount}/{questions.length} answered
                </div>
              </div>

              <div
                className="mt-2 min-h-[140px] max-h-[360px] flex-1 overflow-y-auto overscroll-contain scroll-smooth rounded-lg border border-slate-200/80 bg-slate-50/50 p-2 pr-1"
                aria-label="Question navigation"
              >
                <div className="grid grid-cols-6 gap-2">
                  {questions.map((q, idx) => renderPaletteButton(q, idx))}
                </div>
              </div>

              <div className="mt-3 shrink-0 grid grid-cols-2 gap-2 text-xs">
                <LegendChip color="bg-emerald-600" label="Answered" />
                <LegendChip color="bg-red-600" label="Not Answered" />
                <LegendChip color="bg-violet-600" label="Marked for Review" />
                <LegendChip
                  color="bg-slate-100 border border-slate-300"
                  label="Not Visited"
                />
              </div>
              <div className="mt-2 shrink-0">
                <LegendChip
                  color="bg-violet-600"
                  markerColor="bg-emerald-500"
                  label="Answered & Marked for Review"
                />
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                  Answered &amp; Marked for Review will be considered for
                  evaluation.
                </p>
              </div>

              <div className="mt-3 shrink-0 border-t border-slate-200 pt-3 space-y-2 text-xs text-slate-600">
                <div className="flex items-center justify-between">
                  <span>Counted for evaluation</span>
                  <span className="font-semibold text-slate-900">
                    {answeredCount}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Marked without answer</span>
                  <span className="font-semibold text-slate-900">
                    {markedWithoutAnswerCount}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Not visited (approx)</span>
                  <span className="font-semibold text-slate-900">
                    {notVisitedCount}
                  </span>
                </div>
              </div>

              <div className="shrink-0 pt-3">
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
                  Answered questions, including answered and marked for review,
                  will be considered for evaluation. Marked for review without
                  an answer will not be counted.
                </div>
                <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5" />
                  Exam ends only when the timer finishes.
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* PROCTOR DIRECT WARNING MESSAGE MODAL */}
      {myPresence?.warningMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 border border-amber-300">
            <div className="flex items-center gap-3 text-amber-600">
              <ShieldAlert className="h-8 w-8 shrink-0" />
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Message from Live Proctor
                </h3>
                <p className="text-xs text-amber-800 font-medium">
                  Direct Admin Warning
                </p>
              </div>
            </div>
            <div className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-950 border border-amber-200">
              &quot;{myPresence.warningMessage}&quot;
            </div>
            <div className="flex justify-end">
              <Button
                className="bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                onClick={() => {
                  if (liveSession?.id && user?.id) {
                    void upsertLiveTestPresence(liveSession.id, user.id, {
                      name: user.name || "Student",
                      role: "student",
                      warningMessage: "",
                    });
                  }
                }}
              >
                I Understand &amp; Acknowledge
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ExamMetaStat({
  icon: Icon,
  label,
  value,
  wide = false,
  compact = false,
  emphasized = false,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  wide?: boolean;
  compact?: boolean;
  emphasized?: boolean;
}) {
  return (
    <div
      className={cn(
        "inline-flex items-center rounded-md border border-slate-200/90 bg-white shadow-sm",
        compact && !emphasized && "gap-1 px-1.5 py-0.5",
        compact && emphasized && "gap-1.5 px-2 py-1",
        !compact && "gap-2 px-3 py-2 rounded-lg",
        wide
          ? compact
            ? "max-w-[180px] min-w-0"
            : "max-w-full min-w-[140px] flex-1 basis-[200px]"
          : compact && !emphasized
            ? ""
            : compact && emphasized
              ? "min-w-[72px]"
              : "min-w-[100px]",
      )}
    >
      <Icon
        className={cn(
          "text-indigo-600 shrink-0",
          compact && !emphasized && "w-3 h-3",
          compact && emphasized && "w-4 h-4",
          !compact && "w-4 h-4",
        )}
        aria-hidden
      />
      <div className="min-w-0">
        <div
          className={cn(
            "font-semibold uppercase tracking-wide text-slate-500",
            compact && !emphasized && "text-[8px] leading-none",
            compact && emphasized && "text-[9px] leading-none",
            !compact && "text-[10px]",
          )}
        >
          {label}
        </div>
        <div
          className={cn(
            "font-semibold text-slate-900",
            compact && !emphasized && "text-[11px] leading-tight truncate",
            compact && emphasized && "text-sm leading-tight truncate font-bold",
            !compact && "text-sm",
            wide && !compact && "line-clamp-2",
          )}
          title={typeof value === "string" ? value : undefined}
        >
          {value}
        </div>
      </div>
    </div>
  );
}

function LegendChip({
  color,
  label,
  markerColor,
}: {
  color: string;
  label: string;
  markerColor?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={cn("relative inline-block w-3.5 h-3.5 rounded-sm", color)}
      >
        {markerColor ? (
          <span
            className={cn(
              "absolute -right-1.5 -top-1.5 h-2.5 w-2.5 rounded-full border border-white shadow-sm",
              markerColor,
            )}
            aria-hidden
          />
        ) : null}
      </span>
      <span>{label}</span>
    </div>
  );
}

function useNowTicker(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

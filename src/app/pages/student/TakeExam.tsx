import React, { useEffect, useMemo, useRef, useState } from "react";
import QuestionText from "../../components/exams/QuestionText";
import { useNavigate, useParams } from "react-router";
import { useAuth } from "../../context/AuthContext";
import bannerImage from "../../../banner.jpeg";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Badge } from "../../components/ui/badge";
import { cn } from "../../components/ui/utils";
import { Label } from "../../components/ui/label";
import { Checkbox } from "../../components/ui/checkbox";
import {
  CBT_DECLARATION_TEXT,
  PLATFORM_INSTRUCTIONS_TEXT,
} from "./cbtInstructions";
import {
  CBT_FONT,
  CandidatePhoto,
  CandidateSidebar,
  CbtFooter,
  CbtLogoBar,
  CbtSignInField,
  PaletteShape,
  cbtSystemName,
} from "../../components/exams/CbtParts";
import {
  buildCbtSectionSummary,
  cbtPaletteStatus,
  cbtSectionIdOf,
  cbtSummaryStorageKey,
  getCbtSections,
} from "../../features/exams/cbtSummary";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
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
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Info,
  Layers,
  Loader2,
  Megaphone,
  Pause,
  Radio,
  ShieldAlert,
  Smartphone,
  Timer,
  TriangleAlert,
  UserRound,
  Lock,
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

const INSTRUCTION_PAGES = [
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
  // Picked but not yet saved with "Save & Next".
  const [draft, setDraft] = useState<{ qid: string; option: number } | null>(null);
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

  // Whether a live session is running must be known before deciding if the
  // student may start: it opens the test window and picks the batches.
  const [liveChecked, setLiveChecked] = useState(false);
  const [hasAttempt, setHasAttempt] = useState(false);
  useEffect(() => {
    if (!id) return;
    setLiveChecked(false);
    // Never hold the page for good if the session list cannot be read.
    const giveUp = window.setTimeout(() => setLiveChecked(true), 6000);
    const unsub = subscribeToActiveLiveTestForTest(id, (session) => {
      setLiveSession(session);
      setLiveChecked(true);
    });
    return () => {
      window.clearTimeout(giveUp);
      unsub();
    };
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
  /** Candidate has pressed "Sign In" on the verification screen (per page load). */
  const [loginConfirmed, setLoginConfirmed] = useState(false);
  const [paletteHidden, setPaletteHidden] = useState(false);
  const questionScrollRef = useRef<HTMLDivElement>(null);
  /** 1 = "Instructions", 2 = "Other Important Instructions" + declaration. */
  const [instructionPage, setInstructionPage] = useState<1 | 2>(1);
  const [showInstructionsDialog, setShowInstructionsDialog] = useState(false);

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
    const statusById: Record<string, ReturnType<typeof cbtPaletteStatus>> = {};
    questionIdOrder.forEach((qid) => {
      statusById[qid] = cbtPaletteStatus(
        !!visited[qid],
        answers[qid] != null,
        markedForReview.includes(qid),
      );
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
        setHasAttempt(Boolean(existingAttempt));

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
    if (!liveChecked) return;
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
    liveChecked,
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

  /** The option shown as chosen: the unsaved pick, else the saved answer. */
  const chosenOption = (qid: string) =>
    draft?.qid === qid ? draft.option : answers[qid];

  const storeAnswer = (qid: string, option: number | null) => {
    const next = { ...answers, [qid]: option };
    setAnswers(next);
    try {
      localStorage.setItem(`exam_answers:${testId}:${uid}`, JSON.stringify(next));
    } catch {}
    return next;
  };

  // Choosing an option does not save it: only "Save & Next" or "Mark for
  // Review & Next" does. Choosing the same option again deselects it.
  const handleSelect = (optionIndex: number) => {
    if (!currentQuestion) return;
    if (!isAttemptActive) return;
    if (chosenOption(currentQuestion.id) === optionIndex) {
      handleClear();
      return;
    }
    setDraft({ qid: currentQuestion.id, option: optionIndex });
  };

  const handleClear = () => {
    if (!currentQuestion) return;
    if (!isAttemptActive) return;
    setDraft(null);
    storeAnswer(currentQuestion.id, null);
  };

  /** Saves the unsaved pick, if any, and returns the answers as they now are. */
  const commitDraft = () => {
    if (!currentQuestion || draft?.qid !== currentQuestion.id) return answers;
    setDraft(null);
    return storeAnswer(currentQuestion.id, draft.option);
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
    const next = clamp(index, 0, questions.length - 1);
    // Leaving a question without saving it drops the unsaved pick.
    if (next !== currentIndex) setDraft(null);
    setCurrentIndex(next);
  };
  const goNext = () => goToQuestion(currentIndex + 1);
  const goPrev = () => goToQuestion(currentIndex - 1);

  const handleManualSave = async (answersToSave = answers) => {
    if (!uid || !testId) return;
    try {
      setSaving(true);
      // 8-second wall-clock timeout: if Firestore hangs on a bad connection, the
      // UI isn't frozen forever — the spinner clears and the student can still navigate.
      await withTimeout(
        saveAttemptProgress({ testId, uid, answers: answersToSave, markedForReview }),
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
      // The completion screens (feedback → assessment summary → exit) need the
      // question-status counts, which only exist in this session.
      try {
        sessionStorage.setItem(
          cbtSummaryStorageKey(testId, uid),
          JSON.stringify(
            buildCbtSectionSummary(
              test,
              questions,
              answers,
              markedForReview,
              visited,
            ),
          ),
        );
      } catch {}
      navigate(`/student/tests/${testId}/complete`, {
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

  // The host picks the batches when starting a live test; they need not be the
  // batches the test itself is assigned to.
  const liveForMyBatch =
    liveSession?.status === "active" &&
    enrolledBatches.some(
      (bid) => liveSession.batchId === bid || liveSession.batchIds?.includes(bid),
    );

  const canAccessAsEnrolled =
    !isGuestParticipant &&
    enrolledBatches.length > 0 &&
    (enrolledBatches.some((bid) => examIncludesBatch(test, bid)) ||
      liveForMyBatch ||
      // Their own attempt stays visible after the live session has ended.
      hasAttempt ||
      Boolean(attemptStatus)) &&
    enrolledStudentsCanAccessTest(test);

  if (!canAccessAsGuest && !canAccessAsEnrolled && !liveChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        Loading…
      </div>
    );
  }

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

  const candidateName = user.name || "Student";
  const candidateIdLabel =
    user.studentId || user.studentRecordId || user.email || "";

  // ── Screen 1: candidate sign-in (also takes the test passcode, if any) ──
  const needsPasscode = Boolean(test.accessPasswordHash && !pwVerified);
  if (
    needsPasscode ||
    (!isAttemptSubmitted && !instructionsOk && !loginConfirmed)
  ) {
    const signIn = async () => {
      if (!needsPasscode) {
        setLoginConfirmed(true);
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
        setLoginConfirmed(true);
      } catch (e) {
        console.error(e);
        setPwError("Could not verify password. Please try again.");
      } finally {
        setPwChecking(false);
      }
    };

    return (
      <div className={cn("min-h-screen flex flex-col bg-white", CBT_FONT)}>
        <CbtLogoBar />
        <div className="bg-[#666666] px-4 py-3 text-white">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-xs">System Name :</div>
              <div className="text-3xl font-semibold leading-tight text-yellow-300">
                {cbtSystemName(`${uid}:${testId}`)}
              </div>
              <p className="mt-1 text-xs text-slate-100">
                Kindly contact the invigilator if there are any discrepancies in
                the Name and Photograph displayed on the screen or if the
                photograph is not yours
              </p>
            </div>
            <div className="flex items-center gap-3 sm:text-right">
              <div className="min-w-0">
                <div className="text-xs">Candidate Name :</div>
                <div className="text-3xl font-semibold leading-tight text-yellow-300 break-words">
                  {candidateName}
                </div>
                <div className="text-xs">
                  Subject :{" "}
                  <span className="text-yellow-300">
                    {test.subject || test.title}
                  </span>
                </div>
              </div>
              <CandidatePhoto
                photoURL={photoURL}
                name={candidateName}
                className="h-20 w-20 bg-white shrink-0"
              />
            </div>
          </div>
        </div>

        <div className="flex-1 flex items-start justify-center p-6 sm:pt-12">
          <form
            className="w-full max-w-sm overflow-hidden rounded border border-slate-300 bg-slate-100 shadow-sm"
            onSubmit={(e) => {
              e.preventDefault();
              void signIn();
            }}
          >
            <div className="border-b border-slate-300 bg-slate-200 px-4 py-2 text-sm font-semibold text-slate-700">
              Login
            </div>
            <div className="space-y-3 p-5">
              <CbtSignInField icon={UserRound} label="Candidate ID" value={candidateIdLabel} readOnly />
              {needsPasscode ? (
                <>
                  <CbtSignInField
                    icon={Lock}
                    type="password"
                    autoFocus
                    label="Test passcode"
                    placeholder="Test passcode"
                    value={pwInput}
                    onChange={(value) => {
                      setPwInput(value);
                      setPwError(null);
                    }}
                  />
                  {pwError ? (
                    <div className="text-sm text-rose-600">{pwError}</div>
                  ) : (
                    <div className="text-xs text-slate-500">
                      This test is password protected. Ask your admin / trainer
                      for the passcode.
                    </div>
                  )}
                </>
              ) : null}
              <Button
                type="submit"
                className="w-full bg-sky-500 hover:bg-sky-600 text-white"
                disabled={pwChecking || (needsPasscode && !pwInput.trim())}
              >
                {pwChecking ? "Checking..." : "Sign In"}
              </Button>
              <button
                type="button"
                className="block mx-auto text-xs text-slate-500 underline"
                onClick={handleExit}
              >
                Back to tests
              </button>
            </div>
          </form>
        </div>
        <CbtFooter />
      </div>
    );
  }

  // ── Screens 2 & 3: instructions, then declaration ──
  if (!instructionsOk && !isAttemptSubmitted) {
    const phoneBlocking = monitoringRequired && monitor.link !== "alive";
    const canBegin = instructionsChecked && !phoneBlocking;
    const pageTitle =
      instructionPage === 1 ? "Instructions" : "Other Important Instructions";

    return (
      <div
        className={cn("h-[100dvh] flex flex-col bg-white", CBT_FONT)}
      >
        <CbtLogoBar />
        <div className="flex-1 min-h-0 p-2">
          <div className="flex h-full min-h-0 border-2 border-slate-800">
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="shrink-0 bg-sky-200 px-3 py-1.5 text-sm font-bold text-slate-700">
                {pageTitle}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
                {instructionPage === 1 ? (
                  <>
                    <div className="space-y-3">
                      {INSTRUCTION_PAGES.map((src, idx) => (
                        <img
                          key={src}
                          src={src}
                          alt={`CBT instructions page ${idx + 1}`}
                          className="w-full h-auto object-contain bg-white border border-slate-200"
                          loading="lazy"
                        />
                      ))}
                    </div>
                    <pre
                      className={cn(
                        "whitespace-pre-wrap text-sm leading-relaxed text-slate-900",
                        CBT_FONT,
                      )}
                    >
                      {PLATFORM_INSTRUCTIONS_TEXT.trim()}
                    </pre>
                  </>
                ) : (
                  <>
                    {test.instructions?.trim() ? (
                      <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-900">
                        {test.instructions.trim()}
                      </div>
                    ) : (
                      <p className="text-sm text-slate-700">
                        The instructions are not available in the chosen language.
                      </p>
                    )}

                    {monitoringMode !== "off" && (
                      <MobileMonitorPanel
                        link={monitor.link}
                        session={monitor.session}
                        required={monitoringRequired}
                        error={monitor.error}
                      />
                    )}

                    <label className="flex items-start gap-3 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-800 select-none">
                      <Checkbox
                        className="mt-0.5"
                        checked={instructionsChecked}
                        onCheckedChange={(v) =>
                          setInstructionsChecked(v === true)
                        }
                      />
                      <span className="whitespace-pre-line">{CBT_DECLARATION_TEXT}</span>
                    </label>
                  </>
                )}
              </div>

              <div className="shrink-0 flex items-center justify-between gap-2 border-t border-slate-300 bg-white px-3 py-2">
                {instructionPage === 1 ? (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-slate-300"
                      onClick={handleExit}
                    >
                      Back to tests
                    </Button>
                    <Button
                      className="bg-sky-600 hover:bg-sky-700 text-white"
                      onClick={() => setInstructionPage(2)}
                    >
                      Next &gt;
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      className="border-slate-300"
                      onClick={() => setInstructionPage(1)}
                    >
                      &lt; Previous
                    </Button>
                    <Button
                      className="bg-sky-600 hover:bg-sky-700 text-white"
                      disabled={!canBegin}
                      onClick={() => {
                        localStorage.setItem(instructionsSessionKey, "1");
                        setInstructionsOk(true);
                      }}
                    >
                      {phoneBlocking
                        ? "Connect your phone to continue"
                        : "I am ready to begin"}
                    </Button>
                    <span className="w-[88px] hidden sm:block" aria-hidden />
                  </>
                )}
              </div>
            </div>
            <CandidateSidebar photoURL={photoURL} name={candidateName} />
          </div>
        </div>
        <CbtFooter />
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

  // ── Screen 4: the exam ──
  const sections = getCbtSections(test, questions);
  const activeSectionId = currentQuestion
    ? cbtSectionIdOf(test, currentQuestion)
    : sections[0]?.id;
  const activeSection =
    sections.find((s) => s.id === activeSectionId) ?? sections[0];
  const sectionItems = questions
    .map((q, idx) => ({ q, idx }))
    .filter(({ q }) => cbtSectionIdOf(test, q) === activeSectionId);
  const legendCounts = {
    answered: 0,
    not_answered: 0,
    not_visited: 0,
    marked_for_review: 0,
    answered_marked: 0,
  };
  for (const { q } of sectionItems) legendCounts[paletteStatus[q.id] ?? "not_visited"]++;

  // TNPSC style: with "Answer not known" offered (or blanks refused) every question must be attempted.
  const isMandatory = (q?: ExamQuestionPublic) =>
    Boolean(q) &&
    (!getEffectiveExamSettings(test).allowBlankAnswers ||
      (q!.options || []).some((o) => (o || "").trim().toLowerCase() === "answer not known"));

  const timerUrgent = timeLeftSeconds <= 60 && !isAttemptSubmitted;
  const timeLeftLabel = isAttemptSubmitted
    ? "0:00"
    : `${Math.floor(timeLeftSeconds / 60)}:${String(timeLeftSeconds % 60).padStart(2, "0")}`;

  return (
    <div className={cn("h-[100dvh] flex flex-col overflow-hidden bg-white", CBT_FONT)}>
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

      <CbtLogoBar />

      {/* Test title strip */}
      <div className="shrink-0 flex items-center justify-between gap-3 bg-[#373737] px-3 py-1.5 text-xs text-white">
        <div className="flex min-w-0 items-center gap-3">
          <span className="truncate font-medium text-yellow-300">
            {test.title}
          </span>
          {isAttemptSubmitted ? (
            <Badge className="h-4 bg-emerald-100 px-1.5 py-0 text-[10px] text-emerald-800">
              Submitted
            </Badge>
          ) : null}
        </div>
        <button
          type="button"
          className="flex shrink-0 items-center gap-1 font-semibold hover:underline"
          onClick={() => setShowInstructionsDialog(true)}
        >
          <Info className="h-4 w-4 text-sky-400" />
          Instructions
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
        <div
          className={cn(
            "flex h-full flex-col lg:grid",
            paletteHidden ? "lg:grid-cols-[1fr_0px]" : "lg:grid-cols-[1fr_320px]",
          )}
        >
          {/* ── Question area ── */}
          <section className="relative flex h-full min-h-[430px] shrink-0 flex-col lg:h-auto lg:min-h-0 lg:shrink">
            {submitting && (
              <div
                className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-white/95 backdrop-blur-sm p-4 text-center"
                role="status"
                aria-live="polite"
              >
                <Loader2 className="h-10 w-10 animate-spin text-sky-600 mb-3" />
                <h3 className="text-lg font-bold text-slate-900">
                  Submitting your test...
                </h3>
                <p className="text-sm text-slate-500 mt-1 max-w-sm">
                  Time is up. Please wait while your answers are being evaluated and recorded. Do not close or refresh this page.
                </p>
              </div>
            )}

            <button
              type="button"
              aria-label={paletteHidden ? "Show question panel" : "Hide question panel"}
              onClick={() => setPaletteHidden((v) => !v)}
              className="absolute right-0 top-1/2 z-20 hidden h-14 w-5 -translate-y-1/2 items-center justify-center rounded-l bg-black text-white lg:flex"
            >
              {paletteHidden ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>

            <div className="shrink-0 bg-[#eeeeee] px-3 pb-2 pt-2">
              <span className="relative inline-flex items-center gap-1.5 rounded-sm bg-[#147db2] px-4 py-1.5 text-xs font-semibold text-white after:absolute after:left-1/2 after:top-full after:-translate-x-1/2 after:border-[6px] after:border-transparent after:border-t-[#147db2] after:content-['']">
                Group 1
                <Info className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="shrink-0 flex items-center justify-between border-b border-slate-200 px-3 py-1 text-xs">
              <span className="font-semibold text-slate-700">Sections</span>
              <span
                className={cn(
                  "font-bold tabular-nums",
                  timerUrgent ? "text-red-600" : "text-slate-800",
                )}
                aria-live="polite"
                aria-atomic="true"
              >
                Time Left : {timeLeftLabel}
              </span>
            </div>
            <div className="shrink-0 flex flex-wrap gap-1 px-3 py-1.5 border-b border-slate-200">
              {sections.map((s) => {
                const active = s.id === activeSectionId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      const first = questions.findIndex(
                        (q) => cbtSectionIdOf(test, q) === s.id,
                      );
                      if (first >= 0) goToQuestion(first);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-t px-3 py-1 text-xs font-semibold",
                      active
                        ? "bg-sky-600 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                    )}
                  >
                    {s.name}
                    <Info className="h-3.5 w-3.5" />
                  </button>
                );
              })}
            </div>

            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5">
              <h2 className="text-base font-extrabold text-slate-900">
                Question No. {currentIndex + 1}
              </h2>
              <span className="flex items-center gap-3 text-xs text-slate-600">
                <span>
                  Marks:{" "}
                  <span className="font-semibold text-slate-900">
                    {currentQuestion?.marks ?? 0}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label="Scroll down"
                  onClick={() =>
                    questionScrollRef.current?.scrollBy({ top: 240, behavior: "smooth" })
                  }
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1d7fc4] text-white"
                >
                  <ArrowDown className="h-5 w-5" strokeWidth={3} />
                </button>
              </span>
            </div>

            <div
              ref={questionScrollRef}
              className="flex-1 min-h-0 overflow-y-auto lg:overscroll-contain scroll-smooth"
            >
              <div className="p-4 flex flex-col gap-4">
                {isMandatory(currentQuestion) && !isAttemptSubmitted ? (
                  <div className="flex items-center gap-3 border border-[#e8a33d] bg-[#f7f6cd] px-4 py-3 text-sm font-bold text-slate-900">
                    <TriangleAlert className="h-8 w-8 shrink-0 fill-[#f5a80c] text-white" />
                    Note: This question is mandatory for you to attempt.
                  </div>
                ) : null}
                {currentQuestion?.imageUrl ? (
                  <ExamQuestionImageFrame
                    src={currentQuestion.imageUrl}
                    alt={`Question ${currentIndex + 1} figure`}
                    display="full"
                    zoomable
                  />
                ) : null}

                {currentQuestion?.text?.trim() ? (
                  <div className="text-slate-900 text-base leading-relaxed whitespace-pre-wrap">
                    <QuestionText text={currentQuestion.text} />
                  </div>
                ) : null}

                <div
                  className="flex flex-col gap-1"
                  role="radiogroup"
                  aria-label="Answer choices"
                >
                  {currentQuestion?.options?.slice(0, 5).map((opt, idx) => {
                    const selected = chosenOption(currentQuestion.id) === idx;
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
                          "w-full text-left py-2 px-2 sm:px-3 flex items-center gap-3 rounded border border-transparent transition-colors",
                          "hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400",
                          selected && !showCorrect && "border-sky-200 bg-sky-50",
                          isCorrect && "border-emerald-300 bg-emerald-50/80",
                          isWrongSelected && "border-red-300 bg-red-50/80",
                        )}
                        onClick={() => handleSelect(idx)}
                        disabled={!isAttemptActive}
                      >
                        <span
                          className={cn(
                            "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border bg-white",
                            isCorrect && "border-emerald-600",
                            isWrongSelected && "border-red-600",
                            selected && !showCorrect && "border-sky-600",
                            !radioFilled && "border-slate-500",
                          )}
                          aria-hidden
                        >
                          {radioFilled ? (
                            <span
                              className={cn(
                                "h-2 w-2 rounded-full",
                                isCorrect && "bg-emerald-600",
                                isWrongSelected && "bg-red-600",
                                selected && !showCorrect && "bg-sky-600",
                              )}
                            />
                          ) : null}
                        </span>
                        <span className="text-base font-semibold shrink-0 tabular-nums text-slate-700">
                          {letter}.
                        </span>
                        <span
                          className={cn(
                            "text-base leading-snug min-w-0 flex-1 text-slate-900",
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
                        <span className="font-semibold">{score.maxScore}</span>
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

            <div className="shrink-0 border-t border-slate-300 bg-slate-50 px-3 py-2 flex flex-wrap items-center gap-2 sm:flex-nowrap sm:justify-between">
              <div className="contents sm:flex sm:items-center sm:gap-2 sm:flex-wrap">
                <Button
                  variant="outline"
                  size="lg"
                  className={cn(
                    "w-full rounded-sm bg-white font-normal sm:w-auto",
                    isCurrentMarkedForReview &&
                      "border-violet-600 bg-violet-600 text-white hover:bg-violet-700 hover:text-white",
                  )}
                  onClick={() => {
                    commitDraft();
                    toggleMarkForReview();
                    if (currentIndex < questions.length - 1) goNext();
                  }}
                  disabled={!isAttemptActive}
                >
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
                  size="lg"
                  className="flex-1 rounded-sm bg-white font-normal sm:flex-none"
                  onClick={handleClear}
                  disabled={!isAttemptActive}
                >
                  Clear Response
                </Button>
              </div>

              <div className="contents sm:flex sm:items-center sm:gap-2 sm:justify-end">
                <Button
                  size="lg"
                  className="flex-1 rounded-sm bg-[#147db2] px-8 text-white hover:bg-[#106a98] sm:flex-none"
                  onClick={() => {
                    // Save in the background; don't make the student wait on the network.
                    void handleManualSave(commitDraft());
                    if (currentIndex < questions.length - 1) goNext();
                  }}
                  disabled={!isAttemptActive || submitting}
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  {currentIndex < questions.length - 1 ? "Save & Next" : "Save"}
                </Button>
              </div>
            </div>
          </section>

          {/* ── Right panel: candidate, legend, palette ── */}
          <aside
            className={cn(
              "flex min-h-0 shrink-0 flex-col border-t lg:shrink lg:border-t-0 lg:border-l border-slate-300 bg-white lg:overflow-y-auto",
              paletteHidden && "lg:hidden",
            )}
          >
            <div className="shrink-0 flex items-center gap-3 border-b border-slate-200 p-3">
              <CandidatePhoto
                photoURL={photoURL}
                name={candidateName}
                className="h-16 w-14 shrink-0"
              />
              <div className="min-w-0">
                <div
                  className="truncate text-sm font-bold text-slate-900"
                  title={candidateName}
                >
                  {candidateName}
                </div>
                {candidateIdLabel ? (
                  <div className="truncate text-xs text-slate-500">
                    {candidateIdLabel}
                  </div>
                ) : null}
              </div>
            </div>

            {/* STUDENT LIVE PROCTORING CAMERA FEED WIDGET */}
            {liveSession && (
              <div className="shrink-0 m-3 mb-0 rounded-xl border border-slate-800 bg-slate-950 p-2.5 shadow-md space-y-2 text-white">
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

            {/* ADMIN LIVE VIDEO STREAM & INSTRUCTOR BROADCAST TILE */}
            {liveSession?.proctoringSettings?.enableAdminVideo && (
              <div className="shrink-0 m-3 mb-0 rounded-xl border border-indigo-900/80 bg-slate-950 p-2.5 shadow-md space-y-2 text-white">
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

            {/* Legend with live counts for the open section */}
            <div className="shrink-0 grid grid-cols-2 gap-x-2 gap-y-2 p-3 text-[11px] text-slate-700">
              <div className="flex items-center gap-2">
                <PaletteShape size="sm" status="answered" label={legendCounts.answered} />
                Answered
              </div>
              <div className="flex items-center gap-2">
                <PaletteShape size="sm" status="not_answered" label={legendCounts.not_answered} />
                Not Answered
              </div>
              <div className="flex items-center gap-2">
                <PaletteShape size="sm" status="not_visited" label={legendCounts.not_visited} />
                Not Visited
              </div>
              <div className="flex items-center gap-2">
                <PaletteShape size="sm" status="marked_for_review" label={legendCounts.marked_for_review} />
                Marked for Review
              </div>
              <div className="col-span-2 flex items-center gap-2">
                <PaletteShape size="sm" status="answered_marked" label={legendCounts.answered_marked} />
                <span>
                  Answered &amp; Marked for Review (will also be evaluated)
                </span>
              </div>
            </div>

            <div className="shrink-0 bg-[#147db2] px-3 py-2 text-base font-bold text-white">
              {activeSection?.name}
            </div>
            <div className="shrink-0 bg-[#e5f6fd] px-3 pt-2 text-xs font-bold text-slate-700">
              Choose a Question
            </div>
            <div
              className="flex-1 min-h-[120px] overflow-y-auto lg:overscroll-contain bg-[#e5f6fd] p-3"
              aria-label="Question navigation"
            >
              <div className="grid grid-cols-4 gap-2.5 justify-items-center">
                {sectionItems.map(({ q, idx }) => (
                  <PaletteShape
                    key={q.id}
                    status={paletteStatus[q.id] ?? "not_visited"}
                    label={idx + 1}
                    current={idx === currentIndex}
                    onClick={() => goToQuestion(idx)}
                    title={`Question ${idx + 1}`}
                    required={isMandatory(q)}
                  />
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>

      <CbtFooter />

      <Dialog
        open={showInstructionsDialog}
        onOpenChange={setShowInstructionsDialog}
      >
        <DialogContent className="max-w-4xl max-h-[88vh] overflow-y-auto bg-white">
          <DialogHeader>
            <DialogTitle>Instructions</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {INSTRUCTION_PAGES.map((src, idx) => (
              <img
                key={src}
                src={src}
                alt={`CBT instructions page ${idx + 1}`}
                className="w-full h-auto object-contain border border-slate-200"
                loading="lazy"
              />
            ))}
            <pre
              className={cn(
                "whitespace-pre-wrap text-sm leading-relaxed text-slate-900",
                CBT_FONT,
              )}
            >
              {PLATFORM_INSTRUCTIONS_TEXT.trim()}
            </pre>
          </div>
        </DialogContent>
      </Dialog>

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

function useNowTicker(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

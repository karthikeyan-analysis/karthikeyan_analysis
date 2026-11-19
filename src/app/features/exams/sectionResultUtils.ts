import type {
  ExamAttempt,
  ExamPart,
  ExamQuestionPublic,
  ExamTest,
} from "./types";
import { formatPartLabel } from "./examScoring";

export interface SectionSummary {
  key: "partA" | "partB" | "partC";
  label: string; // e.g. "PART-A (MATHS)"
  fullTitle: string; // e.g. "Part A: Mathematics"
  subject: string; // e.g. "Mathematics"
  totalQuestions: number; // e.g. 35
  maxMarks: number; // e.g. 52.5
}

export interface StudentSectionResult {
  correct: number;
  wrong: number;
  unanswered: number;
  attempted: number;
  marks: number;
  totalQuestions: number;
}

export interface DynamicPartSummary {
  id: string;
  order: number;
  label: string;
  subject: string;
  headerLabel: string;
  fullTitle: string;
  totalQuestions: number;
  maxMarks: number;
  marksPerQ: number;
  questions: ExamQuestionPublic[];
}

export interface StudentThreeSectionBreakdown {
  sNo: number;
  rank: number | string;
  studentName: string;
  studentId: string;
  studentEmail: string;
  partA: StudentSectionResult;
  partB: StudentSectionResult;
  partC: StudentSectionResult;
  totalCorrect: number;
  totalWrong: number;
  totalUnanswered: number;
  totalAttempted: number;
  grandTotalMarks: number;
  maxMarks?: number;
  percentage?: number | null;
  status: string;
  submittedAt: string;
  timeTakenSeconds: number | string;
  rawAttempt: ExamAttempt;
  partBreakdown?: Record<string, StudentSectionResult>;
}

/**
 * Returns true ONLY if the exam is genuinely split part-by-part into multiple sections.
 * Single continuous exams (e.g. standard class tests) must return false.
 */
export function isMultiPartExam(
  test: ExamTest | null | undefined,
  questions?: ExamQuestionPublic[],
): boolean {
  if (!test) return false;
  // If explicitly marked as single part
  if (test.partsMode === "single") return false;

  // If explicitly marked as multi part
  if (test.partsMode === "multi") {
    if (Array.isArray(test.parts) && test.parts.length > 1) {
      return true;
    }
    if (questions && questions.length > 0) {
      const distinctPartIds = new Set(
        questions.map((q) => q.partId).filter(Boolean),
      );
      if (distinctPartIds.size > 1) return true;
    }
    return false;
  }

  // Legacy exams without partsMode:
  if (Array.isArray(test.parts) && test.parts.length > 1) {
    if (questions && questions.length > 0) {
      return questions.some((q) => Boolean(q.partId));
    }
  }

  return false;
}

/**
 * Resolves parts for an exam.
 * If the exam is NOT split part by part, it returns isMultiPart: false with empty part question lists,
 * avoiding any artificial chunking or fake subject headers.
 */
export function resolveThreeSections(
  test: ExamTest | null | undefined,
  questions: ExamQuestionPublic[],
): {
  isMultiPart: boolean;
  partAQuestions: ExamQuestionPublic[];
  partBQuestions: ExamQuestionPublic[];
  partCQuestions: ExamQuestionPublic[];
  dynamicParts: DynamicPartSummary[];
  sectionInfo: {
    partA: SectionSummary;
    partB: SectionSummary;
    partC: SectionSummary;
  };
} {
  const isMultiPart = isMultiPartExam(test, questions);

  const defaultEmptySummary = (key: "partA" | "partB" | "partC"): SectionSummary => ({
    key,
    label: key.toUpperCase(),
    fullTitle: key,
    subject: "",
    totalQuestions: 0,
    maxMarks: 0,
  });

  if (!isMultiPart) {
    return {
      isMultiPart: false,
      partAQuestions: [],
      partBQuestions: [],
      partCQuestions: [],
      dynamicParts: [],
      sectionInfo: {
        partA: defaultEmptySummary("partA"),
        partB: defaultEmptySummary("partB"),
        partC: defaultEmptySummary("partC"),
      },
    };
  }

  const rawParts: ExamPart[] = (test?.parts || [])
    .slice()
    .sort((a, b) => a.order - b.order);

  // Build dynamic parts
  const dynamicParts: DynamicPartSummary[] = rawParts.map((p) => {
    const pQuestions = questions.filter((q) => q.partId === p.id);
    const marksPerQ =
      pQuestions[0]?.marks || test?.defaultMarksPerQuestion || 1.5;
    const maxMarks = pQuestions.reduce(
      (sum, q) => sum + (q.marks || marksPerQ),
      0,
    );
    const headerLabel = p.subject?.trim()
      ? `${p.label.toUpperCase()} (${p.subject.trim().toUpperCase()})`
      : p.label.toUpperCase();
    const fullTitle = formatPartLabel(p);

    return {
      id: p.id,
      order: p.order,
      label: p.label,
      subject: p.subject || "",
      headerLabel,
      fullTitle,
      totalQuestions: pQuestions.length,
      maxMarks,
      marksPerQ,
      questions: pQuestions,
    };
  });

  // Canonical subject matching for Part A (Maths), Part B (Stat), Part C (Eco)
  const usedPartIds = new Set<string>();
  const findPart = (pattern: RegExp) => {
    const match = rawParts.find(
      (p) =>
        !usedPartIds.has(p.id) &&
        (pattern.test(p.subject || "") || pattern.test(p.label || "")),
    );
    if (match) usedPartIds.add(match.id);
    return match;
  };
  const nextUnusedPart = () => {
    const match = rawParts.find((p) => !usedPartIds.has(p.id));
    if (match) usedPartIds.add(match.id);
    return match;
  };

  let partAMatch = findPart(/math/i);
  let partBMatch = findPart(/stat/i);
  let partCMatch = findPart(/eco/i);
  partAMatch = partAMatch || nextUnusedPart();
  partBMatch = partBMatch || nextUnusedPart();
  partCMatch = partCMatch || nextUnusedPart();

  const partAQuestions = partAMatch
    ? questions.filter((q) => q.partId === partAMatch.id)
    : [];
  const partBQuestions = partBMatch
    ? questions.filter((q) => q.partId === partBMatch.id)
    : [];
  const partCQuestions = partCMatch
    ? questions.filter((q) => q.partId === partCMatch.id)
    : [];

  const countA = partAQuestions.length;
  const countB = partBQuestions.length;
  const countC = partCQuestions.length;

  const marksA = partAQuestions.reduce((sum, q) => sum + (q.marks || 1.5), 0);
  const marksB = partBQuestions.reduce((sum, q) => sum + (q.marks || 1.5), 0);
  const marksC = partCQuestions.reduce((sum, q) => sum + (q.marks || 1.5), 0);

  return {
    isMultiPart: true,
    partAQuestions,
    partBQuestions,
    partCQuestions,
    dynamicParts,
    sectionInfo: {
      partA: {
        key: "partA",
        label: partAMatch?.subject
          ? `${partAMatch.label.toUpperCase()} (${partAMatch.subject.toUpperCase()})`
          : "PART-A (MATHS)",
        fullTitle: partAMatch ? formatPartLabel(partAMatch) : "Part A: Mathematics",
        subject: partAMatch?.subject || "Mathematics",
        totalQuestions: countA,
        maxMarks: marksA,
      },
      partB: {
        key: "partB",
        label: partBMatch?.subject
          ? `${partBMatch.label.toUpperCase()} (${partBMatch.subject.toUpperCase()})`
          : "PART-B (STAT)",
        fullTitle: partBMatch ? formatPartLabel(partBMatch) : "Part B: Statistics",
        subject: partBMatch?.subject || "Statistics",
        totalQuestions: countB,
        maxMarks: marksB,
      },
      partC: {
        key: "partC",
        label: partCMatch?.subject
          ? `${partCMatch.label.toUpperCase()} (${partCMatch.subject.toUpperCase()})`
          : "PART-C (ECO)",
        fullTitle: partCMatch ? formatPartLabel(partCMatch) : "Part C: Economics",
        subject: partCMatch?.subject || "Economics",
        totalQuestions: countC,
        maxMarks: marksC,
      },
    },
  };
}

/**
 * Computes exam results for a list of student attempts, ranked by final marks.
 * Works seamlessly for both single-section and multi-part exams.
 */
export function computeThreeSectionBreakdown(params: {
  test: ExamTest | null | undefined;
  questions: ExamQuestionPublic[];
  keys: { id: string; correctIndex: number }[] | null | undefined;
  attempts: ExamAttempt[];
  students: any[];
  resolveParticipant: (
    attempt: ExamAttempt,
    students: any[],
  ) => {
    name: string;
    studentId: string;
    email: string;
  };
}): {
  isMultiPart: boolean;
  dynamicParts: DynamicPartSummary[];
  sectionInfo: {
    partA: SectionSummary;
    partB: SectionSummary;
    partC: SectionSummary;
  };
  rows: StudentThreeSectionBreakdown[];
} {
  const { test, questions, keys, attempts, students, resolveParticipant } =
    params;
  const {
    isMultiPart,
    partAQuestions,
    partBQuestions,
    partCQuestions,
    dynamicParts,
    sectionInfo,
  } = resolveThreeSections(test, questions);

  const correctIndexById = new Map<string, number>(
    (keys || []).map((k) => [k.id, k.correctIndex]),
  );

  const evaluateQuestionList = (
    qList: ExamQuestionPublic[],
    answers: Record<string, number | null | undefined>,
  ): StudentSectionResult => {
    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    let attempted = 0;
    let marks = 0;

    for (const q of qList) {
      const selected = answers[q.id];
      if (selected == null) {
        unanswered++;
        continue;
      }
      attempted++;
      const correctIdx = correctIndexById.get(q.id);
      if (correctIdx == null) continue;
      const qMarks =
        typeof q.marks === "number" && q.marks > 0
          ? q.marks
          : test?.defaultMarksPerQuestion || 1.5;

      if (selected === correctIdx) {
        correct++;
        marks += qMarks;
      } else {
        wrong++;
        if (test?.negativeMarkPerWrong) {
          marks -= test.negativeMarkPerWrong;
        }
      }
    }

    marks = Math.max(0, Math.round(marks * 100) / 100);
    return {
      correct,
      wrong,
      unanswered,
      attempted,
      marks,
      totalQuestions: qList.length,
    };
  };

  const emptySectionResult: StudentSectionResult = {
    correct: 0,
    wrong: 0,
    unanswered: 0,
    attempted: 0,
    marks: 0,
    totalQuestions: 0,
  };

  const calculated = attempts.map((a) => {
    const participant = resolveParticipant(a, students);
    const answers = a.answers || {};

    const evalAll = evaluateQuestionList(questions, answers);

    let partA = emptySectionResult;
    let partB = emptySectionResult;
    let partC = emptySectionResult;
    const partBreakdown: Record<string, StudentSectionResult> = {};

    if (isMultiPart) {
      partA = evaluateQuestionList(partAQuestions, answers);
      partB = evaluateQuestionList(partBQuestions, answers);
      partC = evaluateQuestionList(partCQuestions, answers);
      for (const p of dynamicParts) {
        partBreakdown[p.id] = evaluateQuestionList(p.questions, answers);
      }
    }

    const totalAttempted =
      typeof a.correctCount === "number" && typeof a.wrongCount === "number"
        ? a.correctCount + a.wrongCount
        : evalAll.attempted;
    const totalCorrect =
      typeof a.correctCount === "number" ? a.correctCount : evalAll.correct;
    const totalWrong =
      typeof a.wrongCount === "number" ? a.wrongCount : evalAll.wrong;
    const totalUnanswered =
      typeof a.unansweredCount === "number"
        ? a.unansweredCount
        : evalAll.unanswered;

    const grandTotalMarks =
      typeof a.score === "number" && !isNaN(a.score)
        ? Math.round(a.score * 100) / 100
        : evalAll.marks;

    const maxMarks =
      typeof a.maxScore === "number" && a.maxScore > 0
        ? a.maxScore
        : typeof test?.totalMarks === "number" && test.totalMarks > 0
          ? test.totalMarks
          : questions.reduce((sum, q) => sum + (q.marks || 1.5), 0);

    const percentage =
      maxMarks > 0
        ? Math.round((grandTotalMarks / maxMarks) * 1000) / 10
        : null;

    const startedMs = a.startedAt ? new Date(a.startedAt).getTime() : null;
    const subMs = a.submittedAt ? new Date(a.submittedAt).getTime() : null;
    const timeTakenSeconds =
      startedMs != null && subMs != null
        ? Math.max(0, Math.round((subMs - startedMs) / 1000))
        : "";

    return {
      attempt: a,
      participant,
      partA,
      partB,
      partC,
      partBreakdown,
      totalCorrect,
      totalWrong,
      totalUnanswered,
      totalAttempted,
      grandTotalMarks,
      maxMarks,
      percentage,
      timeTakenSeconds,
    };
  });

  // Sort: submitted attempts first, ranked by grandTotalMarks (descending), then name
  const submitted = calculated.filter((c) => c.attempt.status === "submitted");
  const inProgress = calculated.filter((c) => c.attempt.status !== "submitted");

  submitted.sort((a, b) => {
    if (b.grandTotalMarks !== a.grandTotalMarks) {
      return b.grandTotalMarks - a.grandTotalMarks;
    }
    return (a.participant.name || "").localeCompare(b.participant.name || "");
  });

  inProgress.sort((a, b) =>
    (a.participant.name || "").localeCompare(b.participant.name || ""),
  );

  let denseRank = 0;
  let lastScore: number | undefined = undefined;

  const rows: StudentThreeSectionBreakdown[] = [
    ...submitted,
    ...inProgress,
  ].map((c, index) => {
    let rank: number | string = "—";
    if (c.attempt.status === "submitted") {
      if (lastScore !== c.grandTotalMarks) {
        denseRank++;
        lastScore = c.grandTotalMarks;
      }
      rank = denseRank;
    }

    return {
      sNo: index + 1,
      rank,
      studentName: c.participant.name || "Unknown",
      studentId: c.participant.studentId || "",
      studentEmail: c.participant.email || "",
      partA: c.partA,
      partB: c.partB,
      partC: c.partC,
      partBreakdown: c.partBreakdown,
      totalCorrect: c.totalCorrect,
      totalWrong: c.totalWrong,
      totalUnanswered: c.totalUnanswered,
      totalAttempted: c.totalAttempted,
      grandTotalMarks: c.grandTotalMarks,
      maxMarks: c.maxMarks,
      percentage: c.percentage,
      status: c.attempt.status,
      submittedAt: c.attempt.submittedAt || "",
      timeTakenSeconds: c.timeTakenSeconds,
      rawAttempt: c.attempt,
    };
  });

  return {
    isMultiPart,
    dynamicParts,
    sectionInfo,
    rows,
  };
}

import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Button } from "../../components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../../components/ui/card";
import { Badge } from "../../components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "../../components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  PieChart,
  Send,
  Target,
  Trash2,
  Trophy,
  Users,
  XCircle,
} from "lucide-react";
import { KaBadge, KaButton, KaEmpty, KaPanel } from "../../components/ka/ui";
import { downloadResponseSheetPdf, safeResponseSheetFileName } from "../../features/exams/responseSheetPdf";
import { questionStats, scoreBands, sectionStats } from "../../features/exams/resultAnalysis";
import { plainText } from "../../features/exams/richText";
import bannerImage from "../../../banner.jpeg";
import {
  approveRejoinForAdmin,
  deleteAttemptsForAdmin,
  forceSubmitAttemptForAdmin,
  getExamTest,
  listAttemptsForAdmin,
  listPrivateQuestions,
  listPublicQuestions,
} from "../../features/exams/examApi";
import type {
  ExamAttempt,
  ExamQuestionPrivate,
  ExamQuestionPublic,
  ExamTest,
} from "../../features/exams/types";
import { useData } from "../../context/DataContext";
import * as XLSX from "xlsx";
import {
  displayNameForAttempt,
  resolveAttemptParticipant,
} from "../../features/exams/adminTestReportUtils";
import { formatExamBatchLabel } from "../../features/exams/examBatchUtils";
import { formatPartLabel } from "../../features/exams/examScoring";
import { resultSummary } from "../../features/exams/resultSummary";
import { downloadResultPdf } from "../../features/exams/resultPdf";
import {
  computeThreeSectionBreakdown,
  resolveThreeSections,
} from "../../features/exams/sectionResultUtils";

function safeFileName(name: string) {
  return (name || "export").replace(/[\\/:*?"<>|]+/g, "_");
}

function toIsoOrEmpty(value: any) {
  if (!value) return "";
  try {
    return new Date(value).toISOString();
  } catch {
    return String(value);
  }
}

function asNumberOrEmpty(value: any) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : "";
}

function percentFromAttempt(a: ExamAttempt, maxMarks: number) {
  const max = a.maxScore ?? maxMarks;
  const score = a.score;
  if (score == null || !Number.isFinite(max) || max <= 0) return null;
  return Math.round((score / max) * 1000) / 10;
}

/** Submitted first, highest marks first; ties break by student name. In-progress / not submitted after, by name. */
function sortAttemptsForRankExport(attempts: ExamAttempt[], students: any[]) {
  const nameOf = (a: ExamAttempt) =>
    displayNameForAttempt(a, students).trim().toLowerCase() || a.uid;

  const submitted = attempts.filter((a) => a.status === "submitted");
  const notSubmitted = attempts.filter((a) => a.status !== "submitted");

  submitted.sort((a, b) => {
    const sa = a.score ?? -Infinity;
    const sb = b.score ?? -Infinity;
    if (sb !== sa) return sb - sa;
    return nameOf(a).localeCompare(nameOf(b));
  });
  notSubmitted.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));

  return { ranked: submitted, unranked: notSubmitted };
}

export default function ExamResults() {
  const { id } = useParams();
  const testId = id || "";
  const navigate = useNavigate();
  const { students, batches } = useData();

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [clearingResponses, setClearingResponses] = useState(false);
  const [approvingRejoinUid, setApprovingRejoinUid] = useState<string | null>(
    null,
  );
  const [forcingSubmitUid, setForcingSubmitUid] = useState<string | null>(null);
  const [test, setTest] = useState<ExamTest | null>(null);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [questions, setQuestions] = useState<ExamQuestionPublic[]>([]);
  const [keys, setKeys] = useState<ExamQuestionPrivate[] | null>(null);
  const [tab, setTab] = useState<"ranks" | "subject" | "question" | "performance">("ranks");
  const [showAll, setShowAll] = useState(false);
  const [sheetUid, setSheetUid] = useState<string | null>(null);

  useEffect(() => {
    if (!testId) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const [t, a, qs, k] = await Promise.all([
          getExamTest(testId),
          listAttemptsForAdmin(testId),
          listPublicQuestions(testId).catch(() => [] as ExamQuestionPublic[]),
          listPrivateQuestions(testId).catch(
            () => null as ExamQuestionPrivate[] | null,
          ),
        ]);
        if (cancelled) return;
        setTest(t);
        setAttempts(a);
        setQuestions(qs);
        setKeys(k);
      } catch (e) {
        console.error(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [testId]);

  const batchName = useMemo(() => {
    if (!test) return "";
    return formatExamBatchLabel(test, batches);
  }, [batches, test]);

  const { isMultiPart, dynamicParts, sectionInfo, rows: threeSectionRows } =
    useMemo(() => {
      return computeThreeSectionBreakdown({
        test,
        questions,
        keys,
        attempts,
        students,
        resolveParticipant: resolveAttemptParticipant,
      });
    }, [test, questions, keys, attempts, students]);

  const summary = useMemo(
    () => resultSummary(threeSectionRows),
    [threeSectionRows],
  );

  const pdfRows = useMemo(
    () =>
      threeSectionRows.map((r) => ({
        rank: r.rank,
        studentName: r.studentName,
        studentId: r.studentId,
        score: r.grandTotalMarks,
        maxMarks: r.maxMarks,
        percentage: r.percentage,
        status: r.status,
      })),
    [threeSectionRows],
  );

  const exportResultPdf = async () => {
    if (!test) return;
    await downloadResultPdf(
      {
        title: `Results – ${test.title}`,
        subtitle: `${formatExamBatchLabel(test, batches)} • ${test.subject || ""}`,
        summary,
        rows: pdfRows,
      },
      `${safeFileName(test.title)}-results.pdf`,
    );
  };

  const subtitle = useMemo(() => {
    if (!test) return "";
    if (isMultiPart && dynamicParts.length > 0) {
      const partsDesc = dynamicParts
        .map((p) => `${p.fullTitle} (${p.totalQuestions} Q)`)
        .join(" • ");
      const marksDesc =
        dynamicParts[0]?.marksPerQ != null
          ? ` • ${dynamicParts[0].marksPerQ} marks / question`
          : "";
      return `${partsDesc}${marksDesc}`;
    }
    const qCount = test.totalQuestions || questions.length;
    const mCount =
      test.totalMarks ||
      questions.reduce((sum, q) => sum + (q.marks || 0), 0);
    const neg = test.negativeMarkPerWrong
      ? ` • -${test.negativeMarkPerWrong} mark / wrong`
      : "";
    return `${qCount} Questions • ${mCount} Marks${neg}`;
  }, [test, isMultiPart, dynamicParts, questions]);
  const exportExcel = async () => {
    if (!test) return;
    setExporting(true);
    try {
      let curQuestions = questions;
      let curKeys = keys;
      if (curQuestions.length === 0 || !curKeys) {
        const [qs, k] = await Promise.all([
          listPublicQuestions(testId).catch(() => [] as ExamQuestionPublic[]),
          listPrivateQuestions(testId).catch(
            () => null as ExamQuestionPrivate[] | null,
          ),
        ]);
        curQuestions = qs;
        curKeys = k;
      }

      const {
        isMultiPart: exportIsMultiPart,
        dynamicParts: exportParts,
        rows: computedRows,
      } = computeThreeSectionBreakdown({
        test,
        questions: curQuestions,
        keys: curKeys,
        attempts,
        students,
        resolveParticipant: resolveAttemptParticipant,
      });

      const questionIndexById = new Map<string, number>();
      const questionById = new Map<string, ExamQuestionPublic>();
      for (let i = 0; i < curQuestions.length; i++) {
        questionIndexById.set(curQuestions[i]!.id, i + 1);
        questionById.set(curQuestions[i]!.id, curQuestions[i]!);
      }
      const correctIndexById = new Map<string, number>();
      if (curKeys) {
        for (const k of curKeys) correctIndexById.set(k.id, k.correctIndex);
      }

      const totalQuestions = curQuestions.length;
      const totalMarks =
        typeof test.totalMarks === "number"
          ? test.totalMarks
          : curQuestions.reduce((sum, q) => sum + (q.marks || 0), 0);

      const partsList =
        test.partsMode === "multi"
          ? [...(test.parts || [])].sort((a, b) => a.order - b.order)
          : [];
      const partById = new Map(partsList.map((p) => [p.id, p]));

      // Sheet 1: Ranked results
      const rankedResultRows = computedRows.map((row) => {
        const base: Record<string, any> = {
          "S.No.": row.sNo,
          Rank: row.rank,
          "Student Name": row.studentName,
        };

        if (exportIsMultiPart) {
          for (const p of exportParts) {
            const pRes = row.partBreakdown?.[p.id];
            base[`${p.headerLabel} (out of ${p.totalQuestions})`] =
              pRes?.correct ?? 0;
            base[`${p.headerLabel} Marks`] = pRes?.marks ?? 0;
          }
          base["TOTAL Qus Correct"] = row.totalCorrect;
          base["TOTAL MARKS"] = row.grandTotalMarks;
        } else {
          base["Questions Attempted"] =
            `${row.totalAttempted} / ${totalQuestions}`;
          base["Total Correct"] = row.totalCorrect;
          base["Total Wrong"] = row.totalWrong;
          base["Total Unanswered"] = row.totalUnanswered;
          base["Marks Obtained"] = row.grandTotalMarks;
          base["Max Marks"] = totalMarks;
          base["Percentage"] =
            row.percentage != null ? `${row.percentage}%` : "";
        }

        base["Student ID"] = row.studentId;
        base["Student Email"] = row.studentEmail;
        base["Status"] = row.status;
        base["Submitted At"] = row.submittedAt;
        base["Time Taken (Seconds)"] = row.timeTakenSeconds;
        return base;
      });

      // Sheet 2: QuestionByQuestion
      const exportAttemptOrder = computedRows.map((r) => r.rawAttempt);
      const questionByQuestionRows = exportAttemptOrder.flatMap((a) => {
        const participant = resolveAttemptParticipant(a, students);
        const answers = a.answers || {};
        return curQuestions.map((q) => {
          const selected = answers[q.id] ?? null;
          const correct = curKeys ? correctIndexById.get(q.id) : undefined;
          const selectedText =
            selected != null ? (q.options?.[selected] ?? "") : "";
          const correctText =
            correct != null ? (q.options?.[correct] ?? "") : "";
          const isCorrect =
            correct != null && selected != null ? selected === correct : "";
          const part = q.partId ? partById.get(q.partId) : undefined;
          return {
            examId: test.id,
            examTitle: test.title,
            batch: batchName,
            subject: test.subject,
            uid: a.uid,
            studentRecordId: a.studentRecordId || "",
            studentId: participant.studentId,
            studentName: participant.name,
            studentEmail: participant.email,
            isGuest: participant.isGuest ? "yes" : "no",
            attemptStatus: a.status,
            startedAt: toIsoOrEmpty(a.startedAt),
            submittedAt: toIsoOrEmpty(a.submittedAt),
            partLabel: part?.label || "",
            partSubject: part?.subject || "",
            questionNo: questionIndexById.get(q.id) ?? "",
            questionId: q.id,
            questionText: plainText(q.text || ""),
            marks: asNumberOrEmpty(q.marks),
            optionCount: q.options?.length ?? "",
            selectedIndex: selected ?? "",
            selectedOption: selectedText,
            correctIndex: correct ?? "",
            correctOption: correctText,
            isCorrect,
          };
        });
      });

      // Sheet 3: Wide
      const wideRows = computedRows.map((row) => {
        const a = row.rawAttempt;
        const participant = resolveAttemptParticipant(a, students);
        const base: Record<string, any> = {
          "S.No.": row.sNo,
          Rank: row.rank,
          "Student Name": row.studentName,
          "Student ID": row.studentId,
          "Student Email": row.studentEmail,
          Status: row.status,
          "Total Correct": row.totalCorrect,
          "Total Wrong": row.totalWrong,
          "Total Unanswered": row.totalUnanswered,
          "Grand Total Marks": row.grandTotalMarks,
          Percentage: row.percentage != null ? `${row.percentage}%` : "",
        };

        if (exportIsMultiPart) {
          for (const p of exportParts) {
            const pRes = row.partBreakdown?.[p.id];
            base[`${p.headerLabel} Correct`] = pRes?.correct ?? 0;
            base[`${p.headerLabel} Marks`] = pRes?.marks ?? 0;
          }
        }

        const answers = a.answers || {};
        for (const q of curQuestions) {
          const qNo = questionIndexById.get(q.id) ?? "";
          const selected = answers[q.id] ?? null;
          const correct = curKeys ? correctIndexById.get(q.id) : undefined;
          const letter =
            selected == null || typeof selected !== "number"
              ? ""
              : String.fromCharCode(65 + Math.max(0, selected));
          const correctness =
            correct == null || selected == null || typeof selected !== "number"
              ? ""
              : selected === correct
                ? "C"
                : "W";
          base[`Q${qNo}`] = letter;
          base[`Q${qNo}_status`] = correctness;
        }
        return base;
      });

      // Sheet 4: Submission order
      const submissionOrderRows = [...exportAttemptOrder]
        .filter((a) => a.status === "submitted" && a.submittedAt)
        .sort(
          (a, b) =>
            new Date(a.submittedAt!).getTime() -
            new Date(b.submittedAt!).getTime(),
        )
        .map((a, idx) => {
          const participant = resolveAttemptParticipant(a, students);
          const startedMs = a.startedAt
            ? new Date(a.startedAt).getTime()
            : null;
          const subMs = a.submittedAt
            ? new Date(a.submittedAt).getTime()
            : null;
          const timeTakenSeconds =
            startedMs != null && subMs != null
              ? Math.max(0, Math.round((subMs - startedMs) / 1000))
              : "";
          return {
            submissionRank: idx + 1,
            studentName: participant.name,
            studentId: participant.studentId,
            marksObtained: a.score ?? "",
            maxMarks: a.maxScore ?? totalMarks,
            percentage: percentFromAttempt(a, totalMarks) ?? "",
            submittedAt: toIsoOrEmpty(a.submittedAt),
            timeTakenSeconds,
          };
        });

      const ws = XLSX.utils.json_to_sheet(rankedResultRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Ranked results");

      const ws2 = XLSX.utils.json_to_sheet(questionByQuestionRows);
      XLSX.utils.book_append_sheet(wb, ws2, "QuestionByQuestion");

      const ws3 = XLSX.utils.json_to_sheet(wideRows);
      XLSX.utils.book_append_sheet(wb, ws3, "Wide");

      const ws4 = XLSX.utils.json_to_sheet(submissionOrderRows);
      XLSX.utils.book_append_sheet(wb, ws4, "Submission order");

      const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
      const blob = new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeFileName(test.title)}-results.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
      alert("Export failed");
    } finally {
      setExporting(false);
    }
  };

  const clearResponses = async () => {
    if (!test) return;
    if (attempts.length === 0) {
      alert("No responses to remove.");
      return;
    }

    const ok = window.confirm(
      `Remove all ${attempts.length} response(s) for "${test.title}"?\n\nThis deletes submitted and in-progress attempts. Students can take the test again if it is still available.`,
    );
    if (!ok) return;

    const typed = window.prompt(
      'Type "REMOVE" to confirm deleting all responses for this test.',
    );
    if (typed !== "REMOVE") return;

    setClearingResponses(true);
    try {
      const deleted = await deleteAttemptsForAdmin(testId);
      setAttempts([]);
      alert(`Removed ${deleted} response(s).`);
    } catch (e) {
      console.error(e);
      alert(
        "Failed to remove responses. Check admin permissions and try again.",
      );
    } finally {
      setClearingResponses(false);
    }
  };

  const rejoinNeedsApproval = (attempt: ExamAttempt) => {
    if (attempt.status !== "in_progress") return false;
    if (!attempt.rejoinRequestedAt) return false;
    if (!attempt.rejoinApprovedAt) return true;
    return attempt.rejoinApprovedAt < attempt.rejoinRequestedAt;
  };

  const approveRejoin = async (attempt: ExamAttempt) => {
    setApprovingRejoinUid(attempt.uid);
    try {
      await approveRejoinForAdmin(testId, attempt.uid);
      const approvedAt = new Date().toISOString();
      setAttempts((prev) =>
        prev.map((item) =>
          item.uid === attempt.uid
            ? { ...item, rejoinApprovedAt: approvedAt }
            : item,
        ),
      );
    } catch (e) {
      console.error(e);
      alert("Failed to approve rejoin. Check admin permissions and try again.");
    } finally {
      setApprovingRejoinUid(null);
    }
  };

  const forceSubmit = async (attempt: ExamAttempt) => {
    if (!test || attempt.status !== "in_progress") return;
    const participant = resolveAttemptParticipant(attempt, students);
    const name = participant.name || participant.email || attempt.uid;
    if (
      !window.confirm(
        `Force submit ${name}'s interrupted test? Their saved answers will be scored and a response sheet will become available.`,
      )
    ) return;

    setForcingSubmitUid(attempt.uid);
    try {
      const result = await forceSubmitAttemptForAdmin({
        testId,
        uid: attempt.uid,
        negativeMarkPerWrong: test.negativeMarkPerWrong,
      });
      setAttempts((prev) =>
        prev.map((item) =>
          item.uid === attempt.uid
            ? { ...item, ...result, status: "submitted", submittedAt: new Date().toISOString() }
            : item,
        ),
      );
    } catch (error) {
      console.error("Force submit failed", error);
      alert("Could not force submit this attempt. Please try again.");
    } finally {
      setForcingSubmitUid(null);
    }
  };

  const downloadSheet = async (attempt: ExamAttempt) => {
    if (!test) return;
    const participant = resolveAttemptParticipant(attempt, students);
    const name = safeResponseSheetFileName(`${test.title}-${participant.name || participant.email || attempt.uid}-response-sheet`);
    setSheetUid(attempt.uid);
    try {
      await downloadResponseSheetPdf(
        { test, attempt, questions, keys, participant, bannerImage, photoURL: participant.photoURL, generatedBy: "admin" },
        `${name}.pdf`,
      );
    } catch (e) {
      console.error(e);
      alert("Could not create the response sheet.");
    } finally {
      setSheetUid(null);
    }
  };

  if (loading) {
    return (
      <div className="text-sm text-slate-500 flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading results...
      </div>
    );
  }

  if (!test) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Exam not found</AlertTitle>
        <AlertDescription>Invalid exam id.</AlertDescription>
      </Alert>
    );
  }

  const submittedAttempts = attempts.filter((a) => a.status === "submitted");
  const correctById = new Map<string, number>((keys || []).map((k) => [k.id, k.correctIndex]));
  const ended = Boolean(test.manuallyClosedAt) || (test.endAt ? Date.parse(test.endAt) < Date.now() : false);
  const upcoming = test.startAt ? Date.parse(test.startAt) > Date.now() : false;
  const needsAttention = attempts.some((a) => a.status === "in_progress");
  const maxScore = test.totalMarks || questions.reduce((sum, q) => sum + (q.marks || 0), 0);
  const attemptByRank = new Map(threeSectionRows.map((r) => [r.rawAttempt.uid, r.rawAttempt]));
  const topRows = threeSectionRows.filter((r) => r.status === "submitted").slice(0, 5);

  const sections =
    test.partsMode === "multi" && test.parts?.length
      ? [...test.parts].sort((a, b) => a.order - b.order).map((part) => ({ id: part.id, label: formatPartLabel(part) }))
      : [{ label: test.subject || test.title }];

  const tiles = [
    { label: "Students", value: summary.students, icon: Users, box: "bg-[#EAF2FF] border-[#BFD5FF]", color: "text-[#1D5FD6]" },
    { label: "Submitted", value: summary.submitted, icon: CheckCircle2, box: "bg-[#EAF9EF] border-[#BDE9CB]", color: "text-[#16A34A]" },
    { label: "Not Completed", value: summary.notCompleted, icon: XCircle, box: "bg-[#FEECEC] border-[#F9C4C4]", color: "text-[#DC2626]" },
    { label: "Highest Score", value: summary.highestScore ?? "—", icon: Trophy, box: "bg-[#FFF6E5] border-[#F9DFA8]", color: "text-[#D97706]" },
    { label: "Average Score", value: summary.averageScore ?? "—", icon: BarChart3, box: "bg-[#F3EEFF] border-[#DCCBFF]", color: "text-[#6D28D9]" },
    { label: "Average %", value: summary.averagePercent == null ? "—" : `${summary.averagePercent}%`, icon: Target, box: "bg-[#E6F4FF] border-[#BCE0FB]", color: "text-[#0369A1]" },
  ];

  const tabs = [
    { key: "ranks", label: "Rank List", icon: Trophy },
    { key: "subject", label: "Subject Analysis", icon: BarChart3 },
    { key: "question", label: "Question Analysis", icon: PieChart },
    { key: "performance", label: "Performance Report", icon: FileText },
  ] as const;

  const th = "px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-slate-600";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ka-purple text-white">
            <FileText className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-extrabold text-ka-ink">
              Results – {test.title}
              {test.subject ? ` (${test.subject})` : ""}
            </h2>
            <p className="text-xs text-slate-500">{batchName}</p>
          </div>
        </div>
        {ended ? (
          <KaBadge tone="green" className="bg-[#16A34A] px-3 py-1.5 text-xs text-white">
            <CheckCircle2 className="h-4 w-4" /> Test Completed
          </KaBadge>
        ) : (
          <KaBadge tone={upcoming ? "purple" : "orange"} className="px-3 py-1.5 text-xs">
            {upcoming ? "Test Not Started" : "Test In Progress"}
          </KaBadge>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.label} className={`rounded-xl border px-3 py-3 text-center ${t.box}`}>
            <t.icon className={`mx-auto h-6 w-6 ${t.color}`} />
            <p className="mt-1 text-2xl font-extrabold leading-tight text-ka-ink">{t.value}</p>
            <p className="text-xs font-bold text-slate-700">{t.label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-[13px] font-bold transition ${
              tab === t.key ? "border-ka-purple bg-ka-purple text-white" : "border-[#DCD3FA] bg-ka-lav text-ka-ink hover:bg-[#E4DCFF]"
            }`}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
          </button>
        ))}
      </div>

      {tab === "ranks" && (
        <>
          <KaPanel
            title="Rank List (Top 5)"
            icon={Trophy}
            tone="tint"
            bodyClassName="p-0"
            action={
              <button type="button" className="flex items-center gap-1 text-xs font-bold text-ka-purple" onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Hide All Ranks" : "View All Ranks"} <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          >
            {topRows.length === 0 ? (
              <KaEmpty icon={Trophy} title="No submitted attempts yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F6F4FD]">
                    <tr>
                      <th className={th}>Rank</th>
                      <th className={th}>Student Name</th>
                      <th className={th}>Score / {maxScore}</th>
                      <th className={th}>Percentage</th>
                      <th className={`${th} text-center`}>Response Sheet</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {topRows.map((r) => (
                      <tr key={r.rawAttempt.uid}>
                        <td className="px-3 py-2 font-extrabold text-ka-ink">{r.rank}</td>
                        <td className="px-3 py-2 font-semibold">{r.studentName}</td>
                        <td className="px-3 py-2 text-base font-extrabold text-[#15803D]">{r.grandTotalMarks}</td>
                        <td className="px-3 py-2 font-bold">{r.percentage == null ? "—" : `${r.percentage}%`}</td>
                        <td className="px-3 py-2 text-center">
                          <KaButton
                            size="sm"
                            variant="blue"
                            icon={sheetUid === r.rawAttempt.uid ? Loader2 : Download}
                            disabled={sheetUid !== null}
                            onClick={() => void downloadSheet(attemptByRank.get(r.rawAttempt.uid)!)}
                          >
                            Download
                          </KaButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </KaPanel>

          {(showAll || needsAttention) && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Attempts & Rankings</CardTitle>
                  <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
                </div>
                <Badge variant="outline" className="text-xs">
                  {threeSectionRows.length} total
                </Badge>
              </CardHeader>
              <CardContent>
          {threeSectionRows.length === 0 ? (
            <div className="text-sm text-slate-500">No attempts yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/80">
                    <TableHead className="w-12 text-center font-bold text-slate-900">
                      S.No.
                    </TableHead>
                    <TableHead className="w-14 text-center font-bold text-slate-900">
                      Rank
                    </TableHead>
                    <TableHead className="font-bold text-slate-900 min-w-[180px]">
                      Student Name
                    </TableHead>
                    {isMultiPart ? (
                      dynamicParts.map((part) => (
                        <TableHead
                          key={part.id}
                          className="text-center font-bold text-slate-900"
                        >
                          <div>{part.headerLabel}</div>
                          <div className="text-[11px] font-normal text-slate-500">
                            Correct / {part.totalQuestions} (x{part.marksPerQ} M)
                          </div>
                        </TableHead>
                      ))
                    ) : (
                      <>
                        <TableHead className="text-center font-bold text-slate-900">
                          <div>Attempted</div>
                          <div className="text-[11px] font-normal text-slate-500">
                            out of {test.totalQuestions || questions.length}
                          </div>
                        </TableHead>
                        <TableHead className="text-center font-bold text-emerald-800">
                          <div>Correct</div>
                          <div className="text-[11px] font-normal text-slate-500">
                            Questions
                          </div>
                        </TableHead>
                        <TableHead className="text-center font-bold text-rose-800">
                          <div>Wrong</div>
                          <div className="text-[11px] font-normal text-slate-500">
                            Questions
                          </div>
                        </TableHead>
                        <TableHead className="text-center font-bold text-slate-600">
                          <div>Unanswered</div>
                          <div className="text-[11px] font-normal text-slate-500">
                            Questions
                          </div>
                        </TableHead>
                      </>
                    )}
                    {isMultiPart && (
                      <TableHead className="text-center font-bold text-emerald-800">
                        <div>Total Correct</div>
                        <div className="text-[11px] font-normal text-slate-500">
                          Questions
                        </div>
                      </TableHead>
                    )}
                    <TableHead className="text-center font-bold text-indigo-900">
                      <div>Grand Total</div>
                      <div className="text-[11px] font-normal text-slate-500">
                        Marks
                      </div>
                    </TableHead>
                    <TableHead className="text-center font-bold text-slate-900">
                      <div>Percentage</div>
                      <div className="text-[11px] font-normal text-slate-500">
                        %
                      </div>
                    </TableHead>
                    <TableHead className="text-center font-bold text-slate-900">
                      Status
                    </TableHead>
                    <TableHead className="text-center font-bold text-slate-900">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {threeSectionRows.map((r) => {
                    const a = r.rawAttempt;
                    return (
                      <TableRow
                        key={a.id || a.uid}
                        className="hover:bg-slate-50"
                      >
                        <TableCell className="text-center font-medium text-slate-600 tabular-nums">
                          {r.sNo}
                        </TableCell>
                        <TableCell className="text-center font-bold text-slate-900 tabular-nums">
                          {r.rank}
                        </TableCell>
                        <TableCell className="min-w-[180px]">
                          <div className="font-semibold text-slate-900">
                            {r.studentName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {r.studentId ? `ID: ${r.studentId} • ` : ""}
                            {r.studentEmail || a.uid}
                          </div>
                        </TableCell>
                        {isMultiPart ? (
                          dynamicParts.map((p) => {
                            const pRes = r.partBreakdown?.[p.id];
                            return (
                              <TableCell
                                key={p.id}
                                className="text-center tabular-nums"
                              >
                                <span className="font-bold text-slate-900">
                                  {pRes?.correct ?? 0}
                                </span>
                                <span className="text-xs text-slate-500">
                                  {" "}
                                  / {p.totalQuestions}
                                </span>
                                <span className="block text-xs font-semibold text-indigo-600">
                                  ({pRes?.marks ?? 0} M)
                                </span>
                              </TableCell>
                            );
                          })
                        ) : (
                          <>
                            <TableCell className="text-center tabular-nums font-medium text-slate-700">
                              {r.totalAttempted} /{" "}
                              {test.totalQuestions || questions.length}
                            </TableCell>
                            <TableCell className="text-center tabular-nums">
                              <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 font-bold px-2 py-0.5 text-sm">
                                {r.totalCorrect}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-center tabular-nums font-semibold text-rose-600">
                              {r.totalWrong}
                            </TableCell>
                            <TableCell className="text-center tabular-nums font-medium text-slate-500">
                              {r.totalUnanswered}
                            </TableCell>
                          </>
                        )}
                        {isMultiPart && (
                          <TableCell className="text-center tabular-nums">
                            <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 font-bold px-2 py-0.5 text-sm">
                              {r.totalCorrect}
                            </Badge>
                          </TableCell>
                        )}
                        <TableCell className="text-center tabular-nums">
                          <span className="text-base font-extrabold text-indigo-900">
                            {r.grandTotalMarks}
                          </span>
                        </TableCell>
                        <TableCell className="text-center tabular-nums font-semibold text-slate-800">
                          {r.percentage != null ? `${r.percentage}%` : "—"}
                        </TableCell>
                        <TableCell className="text-center">
                          {r.status === "submitted" ? (
                            <Badge className="bg-emerald-100 text-emerald-800">
                              Submitted
                            </Badge>
                          ) : (
                            <Badge className="bg-indigo-100 text-indigo-800">
                              In progress
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-center">
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            {a.status === "in_progress" && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-rose-200 text-rose-700 hover:bg-rose-50"
                                onClick={() => void forceSubmit(a)}
                                disabled={forcingSubmitUid !== null}
                              >
                                {forcingSubmitUid === a.uid ? (
                                  <Loader2 className="w-3 h-3 animate-spin mr-1" />
                                ) : (
                                  <Send className="w-3 h-3 mr-1" />
                                )}
                                Force Submit
                              </Button>
                            )}
                            {rejoinNeedsApproval(a) ? (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-amber-200 text-amber-800 hover:bg-amber-50"
                                onClick={() => void approveRejoin(a)}
                                disabled={approvingRejoinUid === a.uid}
                              >
                                {approvingRejoinUid === a.uid ? (
                                  <Loader2 className="w-3 h-3 animate-spin mr-1" />
                                ) : (
                                  <CheckCircle2 className="w-3 h-3 mr-1" />
                                )}
                                Approve
                              </Button>
                            ) : a.rejoinApprovedAt && a.status === "in_progress" ? (
                              <Badge className="bg-emerald-100 text-emerald-800">
                                Approved
                              </Badge>
                            ) : a.status === "submitted" ? (
                              <span className="text-xs text-slate-400">—</span>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {tab === "subject" && (
        <KaPanel title="Subject Analysis" icon={BarChart3} tone="tint" bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F6F4FD]">
                <tr>
                  {["Subject / Part", "Questions", "Max Marks", "Average Marks", "Highest", "Accuracy"].map((h) => (
                    <th key={h} className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sectionStats(sections, questions, correctById, attempts).map((s) => (
                  <tr key={s.label}>
                    <td className="px-3 py-2 font-bold text-ka-ink">{s.label}</td>
                    <td className="px-3 py-2">{s.questions}</td>
                    <td className="px-3 py-2">{s.maxMarks}</td>
                    <td className="px-3 py-2 font-bold">{s.averageMarks}</td>
                    <td className="px-3 py-2">{s.highestMarks}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-32 overflow-hidden rounded-full bg-ka-lav">
                          <div className="h-full bg-ka-purple" style={{ width: `${s.accuracy}%` }} />
                        </div>
                        <span className="font-bold">{s.accuracy}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </KaPanel>
      )}

      {tab === "question" && (
        <KaPanel title="Question Analysis" icon={PieChart} tone="tint" bodyClassName="p-0">
          {keys == null || submittedAttempts.length === 0 ? (
            <KaEmpty icon={PieChart} title="Nothing to analyse yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F6F4FD]">
                  <tr>
                    {["Q.No.", "Question", "Correct", "Wrong", "Not Answered", "Accuracy", "Level"].map((h) => (
                      <th key={h} className={th}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {questionStats(questions, correctById, attempts).map((q) => (
                    <tr key={q.id}>
                      <td className="px-3 py-2 font-extrabold">{q.questionNo}</td>
                      <td className="max-w-xs truncate px-3 py-2" title={plainText(q.text)}>
                        {plainText(q.text) || "(picture question)"}
                      </td>
                      <td className="px-3 py-2 font-bold text-[#15803D]">{q.correct}</td>
                      <td className="px-3 py-2 font-bold text-[#DC2626]">{q.wrong}</td>
                      <td className="px-3 py-2">{q.unanswered}</td>
                      <td className="px-3 py-2 font-bold">{q.accuracy}%</td>
                      <td className="px-3 py-2">
                        <KaBadge tone={q.difficulty === "Easy" ? "green" : q.difficulty === "Moderate" ? "orange" : "red"}>{q.difficulty}</KaBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </KaPanel>
      )}

      {tab === "performance" && (
        <KaPanel title="Performance Report" icon={FileText} tone="tint">
          {submittedAttempts.length === 0 ? (
            <KaEmpty icon={FileText} title="No submitted attempts yet" />
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-sm font-bold text-ka-ink">Students by score range</p>
                {(() => {
                  const bands = scoreBands(threeSectionRows.filter((r) => r.status === "submitted").map((r) => r.percentage));
                  const most = Math.max(1, ...bands.map((b) => b.count));
                  return bands.map((b) => (
                    <div key={b.label} className="mb-2 grid grid-cols-[90px_1fr_32px] items-center gap-2 text-xs font-semibold">
                      <span>{b.label}</span>
                      <div className="h-4 overflow-hidden rounded bg-ka-lav">
                        <div className="h-full rounded bg-ka-purple" style={{ width: `${(b.count / most) * 100}%` }} />
                      </div>
                      <span className="text-right">{b.count}</span>
                    </div>
                  ));
                })()}
              </div>
              <div>
                <p className="mb-2 text-sm font-bold text-ka-ink">Need attention (below 40%)</p>
                {(() => {
                  const low = threeSectionRows.filter((r) => r.status === "submitted" && (r.percentage ?? 0) < 40);
                  return low.length === 0 ? (
                    <p className="text-xs text-slate-500">Everyone scored 40% or more.</p>
                  ) : (
                    <ul className="max-h-56 divide-y divide-slate-100 overflow-auto rounded-lg border border-[#E6E2F6]">
                      {low.map((r) => (
                        <li key={r.rawAttempt.uid} className="flex justify-between px-3 py-1.5 text-xs">
                          <span className="font-semibold">{r.studentName}</span>
                          <span className="font-bold text-[#DC2626]">
                            {r.grandTotalMarks} / {maxScore} ({r.percentage ?? 0}%)
                          </span>
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </div>
            </div>
          )}
        </KaPanel>
      )}

      <KaPanel title="Download & Actions" icon={Download} tone="tint">
        <div className="grid gap-3 md:grid-cols-2">
          <button
            type="button"
            onClick={() => void exportResultPdf()}
            disabled={threeSectionRows.length === 0}
            className="flex items-center justify-center gap-4 rounded-xl border-2 border-[#2563EB]/70 bg-[#EEF4FF] px-4 py-5 text-ka-ink transition hover:bg-[#E2ECFF] disabled:opacity-50"
          >
            <FileText className="h-10 w-10 text-[#DC2626]" />
            <span className="border-l border-[#2563EB]/40 pl-4 text-left text-base font-extrabold leading-tight">
              DOWNLOAD
              <br />
              RESULT (PDF)
            </span>
          </button>
          <button
            type="button"
            onClick={() => void exportExcel()}
            disabled={exporting || threeSectionRows.length === 0}
            className="flex items-center justify-center gap-4 rounded-xl border-2 border-[#16A34A]/70 bg-[#EAF9EF] px-4 py-5 text-ka-ink transition hover:bg-[#DCF5E4] disabled:opacity-50"
          >
            {exporting ? <Loader2 className="h-10 w-10 animate-spin text-[#15803D]" /> : <FileSpreadsheet className="h-10 w-10 text-[#15803D]" />}
            <span className="border-l border-[#16A34A]/40 pl-4 text-left text-base font-extrabold leading-tight">
              DOWNLOAD
              <br />
              RESULT (EXCEL)
            </span>
          </button>
        </div>
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <KaButton size="sm" variant="outline" icon={Download} onClick={() => navigate(`/admin/tests/${testId}/response-sheets`)}>
            All Response Sheets
          </KaButton>
          <KaButton size="sm" variant="soft" className="text-red-700" icon={clearingResponses ? Loader2 : Trash2} disabled={clearingResponses || attempts.length === 0} onClick={() => void clearResponses()}>
            {clearingResponses ? "Removing..." : "Remove Responses"}
          </KaButton>
        </div>
      </KaPanel>
    </div>
  );
}

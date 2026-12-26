import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, Download, FileText, Loader2 } from "lucide-react";
import { useData } from "../../context/DataContext";
import { KaButton, kaInput } from "../../components/ka/ui";
import { loadStudentReport, type StudentReport } from "../../features/studentReport/reportApi";
import { downloadStudentReportPdf } from "../../features/studentReport/reportPdf";
import {
  academicSession,
  dmy,
  formatWatch,
  studentInfoRows,
  testScorePercents,
} from "../../features/studentReport/reportUtils";

const PILL: Record<string, string> = {
  Present: "bg-green-100 text-green-700",
  Attended: "bg-green-100 text-green-700",
  Partial: "bg-orange-100 text-orange-700",
  Absent: "bg-red-100 text-red-600",
};

export default function StudentReportPage() {
  const { id } = useParams<{ id: string }>();
  const { students, batches, videos, content } = useData();
  const student = useMemo(() => students.find((s) => s.id === id), [students, id]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [report, setReport] = useState<StudentReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  const batchLabel = useMemo(() => {
    if (!student) return "";
    const ids = [...new Set([...(student.batchIds || []), student.batchId].filter(Boolean))] as string[];
    return ids.map((b) => batches.find((x) => x.id === b)?.name || b).join(", ");
  }, [student, batches]);

  useEffect(() => {
    if (!student) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    loadStudentReport({ student, videos, content, from, to })
      .then((r) => !cancelled && setReport(r))
      .catch((e) => !cancelled && setError(e?.message || "Could not load the report."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [student, videos, content, from, to]);

  if (!student) {
    return (
      <div className="space-y-3 p-6">
        <Link to="/admin/students" className="inline-flex items-center gap-1 text-sm font-semibold text-ka-purple">
          <ArrowLeft className="h-4 w-4" /> Back to students
        </Link>
        <p className="text-slate-600">Student not found (or still loading).</p>
      </div>
    );
  }

  const download = async () => {
    if (!report) return;
    setDownloading(true);
    setError("");
    try {
      await downloadStudentReportPdf({ student, batchLabel, from, to, report });
    } catch (e: any) {
      setError(e?.message || "Could not create the PDF.");
    } finally {
      setDownloading(false);
    }
  };

  const studentLine = `Student: ${student.name} | Batch: ${batchLabel || "—"}`;
  const scores = report ? testScorePercents(report.tests).slice(-12) : [];

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Link to="/admin/students" className="inline-flex items-center gap-1 text-sm font-semibold text-ka-purple">
          <ArrowLeft className="h-4 w-4" /> Back to students
        </Link>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-slate-500">
            From
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${kaInput} block w-40`} />
          </label>
          <label className="text-xs font-semibold text-slate-500">
            To
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${kaInput} block w-40`} />
          </label>
        </div>
      </div>

      <header className="rounded-2xl bg-[#162B4D] px-5 py-4 text-white">
        <h1 className="text-xl font-extrabold tracking-wide">INDIVIDUAL STUDENT REPORT</h1>
        <p className="text-sm text-blue-100">Academic Session {academicSession(new Date())}</p>
      </header>

      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

      <Section title="01. STUDENT INFORMATION">
        <Pairs head={["Particulars", "Details"]} rows={studentInfoRows(student, batchLabel)} />
      </Section>

      {!report && loading && (
        <p className="flex items-center gap-2 text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Building report…
        </p>
      )}

      {report && (
        <div className={loading ? "space-y-4 opacity-60" : "space-y-4"}>
          <Section title="02. LIVE CLASS – DATE-WISE ATTENDANCE REGISTER" sub={studentLine}>
            <Table
              head={["Date", "Subject & Topic", "Duration", "Attended", "Status"]}
              right={[2, 3]}
              empty="No classes in this period."
              rows={report.attendance.map((a) => ({
                key: a.classId,
                cells: [
                  dmy(a.date, true),
                  a.title,
                  a.durationMin ? `${a.durationMin} min` : "—",
                  `${a.attendedMin} min`,
                  <Pill key="s" status={a.status} />,
                ],
              }))}
            />
            <Summary
              title="Attendance Summary"
              items={[
                [String(report.attendanceTotals.present), "Present", "text-green-700"],
                [String(report.attendanceTotals.absent), "Absent", "text-red-600"],
                [String(report.attendanceTotals.partial), "Partial", "text-orange-700"],
                [`${report.attendanceTotals.totalAttendedMin} Min`, "Total Attended", "text-ka-ink"],
              ]}
            />
            <p className="text-xs text-slate-400">
              Present = at least 75% of the class attended; Partial = some time; Absent = none.
            </p>
          </Section>

          <Section title="03. CBT TEST – DATE-WISE PERFORMANCE REGISTER" sub={studentLine}>
            <Table
              head={["Date", "Test / Topic", "Questions", "Marks", "Status"]}
              right={[2, 3]}
              empty="No tests in this period."
              rows={report.tests.map((t) => ({
                key: t.testId,
                cells: [
                  dmy(t.date, true),
                  t.title,
                  t.questions || "—",
                  t.marks == null ? "—" : t.marks,
                  <Pill key="s" status={t.status} />,
                ],
              }))}
            />
            <Summary
              title="Test Summary"
              items={[
                [String(report.testTotals.attended), "Tests Attended", "text-green-700"],
                [String(report.testTotals.absent), "Tests Absent", "text-red-600"],
                [String(report.testTotals.totalMarks), "Total Marks Obtained", "text-ka-ink"],
                [
                  report.testTotals.averageMarks == null ? "—" : String(report.testTotals.averageMarks),
                  "Average Marks",
                  "text-ka-ink",
                ],
              ]}
            />
          </Section>

          <Section title="04. PERFORMANCE CHARTS">
            <ShareBar
              title="Class attendance"
              parts={[
                ["Present", report.attendanceTotals.present, "bg-green-600"],
                ["Partial", report.attendanceTotals.partial, "bg-orange-500"],
                ["Absent", report.attendanceTotals.absent, "bg-red-500"],
              ]}
            />
            <ShareBar
              title="CBT tests"
              parts={[
                ["Attended", report.testTotals.attended, "bg-ka-purple"],
                ["Absent", report.testTotals.absent, "bg-red-500"],
              ]}
            />
            {scores.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-bold text-ka-ink">Test scores (%)</p>
                <div className="flex h-44 items-end gap-3 border-b border-slate-200 pt-5">
                  {scores.map((s, i) => (
                    <div key={i} title={`${s.title}: ${s.percent}%`} className="flex h-full max-w-20 flex-1 flex-col justify-end">
                      <span className="text-center text-xs font-bold text-ka-ink">{s.percent}%</span>
                      <div className="rounded-t bg-ka-purple" style={{ height: `${s.percent}%` }} />
                    </div>
                  ))}
                </div>
                <div className="mt-1 flex gap-3">
                  {scores.map((s, i) => (
                    <span key={i} className="max-w-20 flex-1 text-center text-[11px] text-slate-500">
                      {dmy(s.date, true)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Section>

          <Section title="05. RECORDED CLASS HISTORY">
            <Pairs
              alignRight
              head={["Particulars", "Details"]}
              rows={[
                ["Videos Uploaded", String(report.recorded.uploaded)],
                ["Videos Watched", String(report.recorded.watched)],
                ["Total Watch Duration", formatWatch(report.recorded.totalWatchSeconds)],
                ["Videos Not Watched", String(report.recorded.notWatched)],
              ]}
            />
            <p className="text-xs text-slate-400">
              Watch time counts only from when tracking was released; earlier viewing is not recorded.
            </p>
          </Section>

          <Section title="06. STUDY MATERIAL ACTIVITY">
            <Pairs
              alignRight
              head={["Activity", "Count"]}
              rows={[
                ["Daily Notes Uploaded", String(report.material.notesUploaded)],
                ["Notes Viewed", String(report.material.notesViewed)],
                ["Worksheets Uploaded", String(report.material.worksheetsUploaded)],
                ["Worksheets Completed", String(report.material.worksheetsCompleted)],
              ]}
            />
          </Section>
        </div>
      )}

      <section className="rounded-2xl border border-[#E6E2F6] bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-extrabold text-ka-ink">ADMIN – DOWNLOAD REPORT</h2>
        <div className="flex flex-wrap items-center gap-3">
          <FileText className="h-9 w-9 text-red-500" />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 font-bold text-ka-ink">
              Individual Student PDF
              <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-700">Recommended</span>
            </p>
            <p className="text-xs text-slate-500">Complete academic history with charts</p>
          </div>
          <KaButton size="lg" icon={Download} onClick={() => void download()} disabled={!report || loading || downloading}>
            {downloading ? "Preparing…" : "Download Individual Student PDF"}
          </KaButton>
        </div>
      </section>
    </div>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-[#E6E2F6] bg-white p-4 shadow-sm">
      <div>
        <h2 className="text-base font-extrabold text-ka-ink">{title}</h2>
        {sub && <p className="text-xs text-slate-500">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

function Pairs({ head, rows, alignRight }: { head: [string, string]; rows: [string, string][]; alignRight?: boolean }) {
  const value = alignRight ? "py-2 text-right" : "py-2";
  return (
    <table className="w-full text-sm text-ka-ink">
      <thead>
        <tr className="border-b border-slate-200 text-left">
          <th className="w-1/2 py-2 font-bold">{head[0]}</th>
          <th className={`${value} font-bold`}>{head[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, v]) => (
          <tr key={label} className="border-b border-slate-100">
            <td className="py-2">{label}</td>
            <td className={value}>{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Table({
  head,
  rows,
  right,
  empty,
}: {
  head: string[];
  rows: { key: string; cells: ReactNode[] }[];
  /** Column indexes that are right aligned (numbers). */
  right: number[];
  empty: string;
}) {
  const align = (i: number) => (right.includes(i) ? "text-right" : "text-left");
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-ka-ink">
        <thead>
          <tr className="border-b border-slate-200">
            {head.map((h, i) => (
              <th key={h} className={`px-2 py-2 font-bold ${align(i)}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-slate-100">
              {r.cells.map((c, i) => (
                <td key={i} className={`px-2 py-2 ${align(i)} ${i === 0 ? "whitespace-nowrap" : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={head.length} className="py-4 text-center text-slate-400">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Pill({ status }: { status: string }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${PILL[status] || ""}`}>{status}</span>;
}

function Summary({ title, items }: { title: string; items: [string, string, string][] }) {
  return (
    <div className="pt-1">
      <h3 className="mb-2 text-sm font-extrabold text-ka-ink">{title}</h3>
      <div className="grid grid-cols-2 gap-3">
        {items.map(([value, label, tone]) => (
          <div key={label}>
            <p className={`text-2xl font-extrabold ${tone}`}>{value}</p>
            <p className="text-xs text-slate-500">{label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function ShareBar({ title, parts }: { title: string; parts: [string, number, string][] }) {
  const total = parts.reduce((s, [, v]) => s + v, 0);
  return (
    <div>
      <p className="mb-1 text-sm font-bold text-ka-ink">{title}</p>
      <div className="flex h-4 overflow-hidden rounded-full bg-slate-100">
        {parts.map(([label, v, color]) =>
          total && v ? <div key={label} className={color} style={{ width: `${(v / total) * 100}%` }} /> : null,
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-4 text-xs text-ka-ink">
        {parts.map(([label, v, color]) => (
          <span key={label} className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-sm ${color}`} />
            {label}: {v}
          </span>
        ))}
      </div>
    </div>
  );
}

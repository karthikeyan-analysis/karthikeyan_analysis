import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, Download, Loader2 } from "lucide-react";
import { useData } from "../../context/DataContext";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Badge } from "../../components/ui/badge";
import { loadStudentReport, type StudentReport } from "../../features/studentReport/reportApi";
import { downloadStudentReportPdf } from "../../features/studentReport/reportPdf";
import { formatWatch } from "../../features/studentReport/reportUtils";

const dateOnly = (iso: string) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
};
const mins = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);

const STATUS_TONE: Record<string, string> = {
  Present: "bg-emerald-100 text-emerald-800",
  Attended: "bg-emerald-100 text-emerald-800",
  Partial: "bg-amber-100 text-amber-800",
  Absent: "bg-rose-100 text-rose-800",
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-xl font-semibold text-slate-900">{value}</p>
    </div>
  );
}

function Section({ no, title, children }: { no: string; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-indigo-700 bg-indigo-50 rounded px-3 py-2">
        {no} · {title}
      </h2>
      {children}
    </section>
  );
}

export default function StudentReportPage() {
  const { id } = useParams<{ id: string }>();
  const { students, batches, videos, content } = useData();
  const student = useMemo(() => students.find((s) => s.id === id), [students, id]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [report, setReport] = useState<StudentReport | null>(null);
  const [loading, setLoading] = useState(false);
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
      <div className="p-6 space-y-3">
        <Link to="/admin/students" className="text-sm text-indigo-600 inline-flex items-center gap-1">
          <ArrowLeft className="w-4 h-4" /> Back to students
        </Link>
        <p className="text-slate-600">Student not found (or still loading).</p>
      </div>
    );
  }

  const download = async () => {
    if (!report) return;
    try {
      await downloadStudentReportPdf({ student, batchLabel, from, to, report });
    } catch (e: any) {
      setError(e?.message || "PDF failed");
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-5xl">
      <Link to="/admin/students" className="text-sm text-indigo-600 inline-flex items-center gap-1">
        <ArrowLeft className="w-4 h-4" /> Back to students
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Individual Student Report</h1>
          <p className="text-sm text-slate-500">
            {student.name} · {student.studentId} · {batchLabel || "No batch"}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-500">
            From
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-40" />
          </label>
          <label className="text-xs text-slate-500">
            To
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-40" />
          </label>
          <Button onClick={download} disabled={!report || loading} className="bg-indigo-600 hover:bg-indigo-700">
            <Download className="w-4 h-4 mr-2" />
            Download Individual Student PDF
          </Button>
        </div>
      </div>

      {error && <p className="rounded border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {loading && !report && (
        <p className="flex items-center gap-2 text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" /> Building report…
        </p>
      )}

      {report && (
        <div className={loading ? "opacity-60 space-y-6" : "space-y-6"}>
          <Section no="01" title="Student Details">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="Name" value={student.name} />
              <Stat label="Student ID" value={student.studentId} />
              <Stat label="Batch" value={batchLabel || "—"} />
              <Stat label="Enrolled on" value={dateOnly(student.enrolledDate)} />
            </div>
          </Section>

          <Section no="02" title="Live Class Attendance">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="Present" value={String(report.attendanceTotals.present)} />
              <Stat label="Partial" value={String(report.attendanceTotals.partial)} />
              <Stat label="Absent" value={String(report.attendanceTotals.absent)} />
              <Stat label="Time attended" value={mins(report.attendanceTotals.totalAttendedMin)} />
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr><th className="p-2">Date</th><th className="p-2">Class</th><th className="p-2">Duration</th><th className="p-2">Attended</th><th className="p-2">Status</th></tr>
                </thead>
                <tbody>
                  {report.attendance.map((a) => (
                    <tr key={a.classId} className="border-t border-slate-100">
                      <td className="p-2 whitespace-nowrap">{dateOnly(a.date)}</td>
                      <td className="p-2">{a.title}</td>
                      <td className="p-2">{a.durationMin ? mins(a.durationMin) : "—"}</td>
                      <td className="p-2">{mins(a.attendedMin)}</td>
                      <td className="p-2"><Badge className={STATUS_TONE[a.status]}>{a.status}</Badge></td>
                    </tr>
                  ))}
                  {!report.attendance.length && <tr><td colSpan={5} className="p-4 text-center text-slate-400">No classes in this period.</td></tr>}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-400">Present = at least 75% of the class attended; Partial = some time; Absent = none.</p>
          </Section>

          <Section no="03" title="Test Register">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="Attended" value={String(report.testTotals.attended)} />
              <Stat label="Absent" value={String(report.testTotals.absent)} />
              <Stat label="Total marks" value={String(report.testTotals.totalMarks)} />
              <Stat label="Average (attended tests)" value={report.testTotals.averageMarks == null ? "—" : String(report.testTotals.averageMarks)} />
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr><th className="p-2">Date</th><th className="p-2">Test</th><th className="p-2">Questions</th><th className="p-2">Marks</th><th className="p-2">Status</th></tr>
                </thead>
                <tbody>
                  {report.tests.map((t) => (
                    <tr key={t.testId} className="border-t border-slate-100">
                      <td className="p-2 whitespace-nowrap">{dateOnly(t.date)}</td>
                      <td className="p-2">{t.title}</td>
                      <td className="p-2">{t.questions || "—"}</td>
                      <td className="p-2">{t.marks == null ? "—" : t.maxMarks ? `${t.marks} / ${t.maxMarks}` : t.marks}</td>
                      <td className="p-2"><Badge className={STATUS_TONE[t.status]}>{t.status}</Badge></td>
                    </tr>
                  ))}
                  {!report.tests.length && <tr><td colSpan={5} className="p-4 text-center text-slate-400">No tests in this period.</td></tr>}
                </tbody>
              </table>
            </div>
          </Section>

          <Section no="04" title="Recorded Class History">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="Uploaded" value={String(report.recorded.uploaded)} />
              <Stat label="Watched" value={String(report.recorded.watched)} />
              <Stat label="Not watched" value={String(report.recorded.notWatched)} />
              <Stat label="Total watch time" value={formatWatch(report.recorded.totalWatchSeconds)} />
            </div>
            <p className="text-xs text-slate-400">Watch time counts only from when the tracking update was released; earlier viewing is not recorded.</p>
          </Section>

          <Section no="05" title="Study Material">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="Notes uploaded" value={String(report.material.notesUploaded)} />
              <Stat label="Notes viewed" value={String(report.material.notesViewed)} />
              <Stat label="Worksheets given" value={String(report.material.worksheetsUploaded)} />
              <Stat label="Worksheets completed" value={String(report.material.worksheetsCompleted)} />
            </div>
          </Section>
        </div>
      )}
    </div>
  );
}

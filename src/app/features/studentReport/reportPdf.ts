import type { StudentReport } from "./reportApi";
import { formatWatch } from "./reportUtils";

export interface ReportPdfInput {
  student: { name: string; studentId: string; email: string; enrolledDate: string };
  batchLabel: string;
  from: string;
  to: string;
  report: StudentReport;
}

const dateOnly = (iso: string) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
};
const mins = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);

/** Plain jsPDF report; manual pagination, no autotable. */
export async function buildStudentReportPdf(input: ReportPdfInput) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const left = 14;
  const right = 196;
  const bottom = 282;
  let y = 16;

  const ensure = (h: number) => {
    if (y + h > bottom) {
      doc.addPage();
      y = 16;
    }
  };
  const clip = (text: string, width: number) => {
    let t = text;
    while (t.length > 1 && doc.getTextWidth(t) > width - 2) t = t.slice(0, -1);
    return t === text ? t : `${t.trimEnd()}…`;
  };
  const section = (no: string, title: string) => {
    ensure(16);
    y += 3;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setFillColor(238, 242, 255);
    doc.rect(left, y - 5, right - left, 8, "F");
    doc.text(`${no}  ${title}`, left + 2, y);
    doc.setFont("helvetica", "normal");
    y += 8;
  };
  const stats = (pairs: [string, string][]) => {
    ensure(14);
    const w = (right - left) / pairs.length;
    pairs.forEach(([label, value], i) => {
      doc.setFontSize(8);
      doc.setTextColor(100);
      doc.text(label, left + i * w, y);
      doc.setTextColor(0);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text(value, left + i * w, y + 6);
      doc.setFont("helvetica", "normal");
    });
    y += 13;
  };
  const table = (cols: { h: string; w: number }[], rows: string[][]) => {
    const xs: number[] = [];
    cols.reduce((x, c) => (xs.push(x), x + c.w), left);
    const head = () => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setFillColor(248, 250, 252);
      doc.rect(left, y - 4.5, right - left, 6.5, "F");
      cols.forEach((c, i) => doc.text(c.h, xs[i] + 1, y));
      doc.setFont("helvetica", "normal");
      y += 6.5;
    };
    ensure(20);
    head();
    if (!rows.length) {
      doc.setFontSize(9);
      doc.setTextColor(120);
      doc.text("No records in this period.", left + 1, y);
      doc.setTextColor(0);
      y += 7;
      return;
    }
    for (const r of rows) {
      if (y > bottom) {
        doc.addPage();
        y = 16;
        head();
      }
      doc.setFontSize(9);
      r.forEach((t, i) => doc.text(clip(t, cols[i].w), xs[i] + 1, y));
      doc.setDrawColor(226, 232, 240);
      doc.line(left, y + 2, right, y + 2);
      y += 6.5;
    }
  };

  const { student, report: r } = input;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("Individual Student Report", left, y);
  y += 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100);
  const period = input.from || input.to ? `${input.from || "start"} to ${input.to || "today"}` : "All time";
  doc.text(`Period: ${period}   ·   Generated ${dateOnly(new Date().toISOString())}`, left, y);
  doc.setTextColor(0);
  y += 4;

  section("01", "Student Details");
  const info: [string, string][] = [
    ["Name", student.name],
    ["Student ID", student.studentId],
    ["Email", student.email],
    ["Batch", input.batchLabel || "—"],
    ["Enrolled on", dateOnly(student.enrolledDate)],
  ];
  doc.setFontSize(9.5);
  info.forEach(([k, v]) => {
    ensure(6);
    doc.setTextColor(100);
    doc.text(k, left + 2, y);
    doc.setTextColor(0);
    doc.text(clip(v, 140), left + 38, y);
    y += 5.5;
  });

  section("02", "Live Class Attendance");
  stats([
    ["Present", String(r.attendanceTotals.present)],
    ["Partial", String(r.attendanceTotals.partial)],
    ["Absent", String(r.attendanceTotals.absent)],
    ["Time attended", mins(r.attendanceTotals.totalAttendedMin)],
  ]);
  table(
    [
      { h: "Date", w: 26 },
      { h: "Class", w: 76 },
      { h: "Duration", w: 24 },
      { h: "Attended", w: 26 },
      { h: "Status", w: 30 },
    ],
    r.attendance.map((a) => [dateOnly(a.date), a.title, a.durationMin ? mins(a.durationMin) : "—", mins(a.attendedMin), a.status]),
  );

  section("03", "Test Register");
  stats([
    ["Attended", String(r.testTotals.attended)],
    ["Absent", String(r.testTotals.absent)],
    ["Total marks", String(r.testTotals.totalMarks)],
    ["Average (attended tests)", r.testTotals.averageMarks == null ? "—" : String(r.testTotals.averageMarks)],
  ]);
  table(
    [
      { h: "Date", w: 26 },
      { h: "Test", w: 76 },
      { h: "Questions", w: 24 },
      { h: "Marks", w: 26 },
      { h: "Status", w: 30 },
    ],
    r.tests.map((t) => [
      dateOnly(t.date),
      t.title,
      String(t.questions || "—"),
      t.marks == null ? "—" : t.maxMarks ? `${t.marks} / ${t.maxMarks}` : String(t.marks),
      t.status,
    ]),
  );

  section("04", "Recorded Class History");
  stats([
    ["Uploaded", String(r.recorded.uploaded)],
    ["Watched", String(r.recorded.watched)],
    ["Not watched", String(r.recorded.notWatched)],
    ["Total watch time", formatWatch(r.recorded.totalWatchSeconds)],
  ]);

  section("05", "Study Material");
  stats([
    ["Notes uploaded", String(r.material.notesUploaded)],
    ["Notes viewed", String(r.material.notesViewed)],
    ["Worksheets given", String(r.material.worksheetsUploaded)],
    ["Worksheets completed", String(r.material.worksheetsCompleted)],
  ]);

  return doc;
}

export async function downloadStudentReportPdf(input: ReportPdfInput) {
  const safe = input.student.studentId.replace(/[^\w-]+/g, "_") || "student";
  (await buildStudentReportPdf(input)).save(`student-report-${safe}.pdf`);
}

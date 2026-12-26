import type { StudentReport } from "./reportApi";
import { academicSession, dmy, formatWatch, studentInfoRows, testScorePercents } from "./reportUtils";

export interface ReportPdfInput {
  student: {
    name: string;
    studentId: string;
    course?: string;
    enrolledDate?: string;
    admissionTime?: string;
    validUntil?: string;
    status: "active" | "inactive";
  };
  batchLabel: string;
  from: string;
  to: string;
  report: StudentReport;
}

type Rgb = [number, number, number];
const NAVY: Rgb = [22, 43, 77];
const PURPLE: Rgb = [76, 29, 181];
const INK: Rgb = [17, 26, 69];
const GREY: Rgb = [110, 116, 139];
const LINE: Rgb = [228, 231, 240];
const GREEN: Rgb = [21, 128, 61];
const RED: Rgb = [220, 38, 38];
const ORANGE: Rgb = [180, 83, 9];
const PILL: Record<string, [Rgb, Rgb]> = {
  Present: [[220, 252, 231], GREEN],
  Attended: [[220, 252, 231], GREEN],
  Partial: [[255, 237, 213], ORANGE],
  Absent: [[254, 226, 226], RED],
};

/** A4 report drawn with jsPDF only; charts are plain rectangles so they print sharply. */
export async function buildStudentReportPdf(input: ReportPdfInput) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const left = 14;
  const right = 196;
  const width = right - left;
  const bottom = 280;
  let y = 0;

  const ink = (c: Rgb) => doc.setTextColor(c[0], c[1], c[2]);
  const fill = (c: Rgb) => doc.setFillColor(c[0], c[1], c[2]);
  const font = (size: number, bold = false) => {
    doc.setFontSize(size);
    doc.setFont("helvetica", bold ? "bold" : "normal");
  };
  const ensure = (h: number) => {
    if (y + h > bottom) {
      doc.addPage();
      y = 18;
    }
  };
  const clip = (text: string, max: number) => {
    let t = text;
    while (t.length > 1 && doc.getTextWidth(t) > max - 2) t = t.slice(0, -1);
    return t === text ? t : `${t.trimEnd()}...`;
  };
  const rule = () => {
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.line(left, y + 2.5, right, y + 2.5);
  };
  const section = (title: string, need = 34) => {
    ensure(need);
    y += 5;
    font(12, true);
    ink(INK);
    doc.text(title, left, y);
    y += 8;
  };
  const sub = (text: string) => {
    font(8.5);
    ink(GREY);
    doc.text(clip(text, width), left, y - 2);
    y += 4;
  };

  /** Two columns: label on the left, value in the middle or at the right edge. */
  const pairs = (head: [string, string], rows: [string, string][], alignRight = false) => {
    const x = alignRight ? right : left + 90;
    const opts = alignRight ? { align: "right" as const } : undefined;
    ensure(14);
    font(9.5, true);
    ink(INK);
    doc.text(head[0], left, y);
    doc.text(head[1], x, y, opts);
    rule();
    y += 7.5;
    for (const [k, v] of rows) {
      ensure(8);
      font(9.5);
      ink(INK);
      doc.text(k, left, y);
      doc.text(clip(v, 90), x, y, opts);
      rule();
      y += 7.5;
    }
  };

  const table = (
    cols: { h: string; w: number; right?: boolean; pill?: boolean }[],
    rows: string[][],
    empty: string,
  ) => {
    const xs: number[] = [];
    cols.reduce((x, c) => (xs.push(x), x + c.w), left);
    const put = (text: string, i: number) => {
      const c = cols[i];
      doc.text(clip(text, c.w), c.right ? xs[i] + c.w - 3 : xs[i], y, c.right ? { align: "right" } : undefined);
    };
    const head = () => {
      font(9, true);
      ink(INK);
      cols.forEach((c, i) => put(c.h, i));
      rule();
      y += 7.5;
    };
    ensure(20);
    head();
    if (!rows.length) {
      font(9);
      ink(GREY);
      doc.text(empty, left, y);
      y += 7.5;
      return;
    }
    for (const r of rows) {
      if (y > bottom) {
        doc.addPage();
        y = 18;
        head();
      }
      r.forEach((t, i) => {
        font(9);
        if (cols[i].pill && PILL[t]) {
          const [bg, fg] = PILL[t];
          fill(bg);
          doc.roundedRect(xs[i], y - 4, 20, 5.6, 2, 2, "F");
          font(8, true);
          ink(fg);
          doc.text(t, xs[i] + 10, y, { align: "center" });
        } else {
          ink(INK);
          put(t, i);
        }
      });
      rule();
      y += 7.5;
    }
  };

  const summary = (title: string, items: { value: string; label: string; color: Rgb }[]) => {
    ensure(34);
    y += 4;
    font(10.5, true);
    ink(INK);
    doc.text(title, left, y);
    y += 8;
    items.forEach((it, i) => {
      const x = left + (i % 2) * (width / 2);
      const yy = y + Math.floor(i / 2) * 12;
      font(14, true);
      ink(it.color);
      doc.text(it.value, x, yy);
      font(8);
      ink(GREY);
      doc.text(it.label, x, yy + 4);
    });
    y += Math.ceil(items.length / 2) * 12 + 2;
  };

  /** One horizontal bar split into coloured shares, with a legend. */
  const shareBar = (title: string, parts: { label: string; value: number; color: Rgb }[]) => {
    ensure(22);
    font(9.5, true);
    ink(INK);
    doc.text(title, left, y);
    y += 3;
    const total = parts.reduce((s, p) => s + p.value, 0);
    fill([238, 240, 246]);
    doc.rect(left, y, width, 6, "F");
    let x = left;
    for (const p of parts) {
      if (!total || !p.value) continue;
      const w = (p.value / total) * width;
      fill(p.color);
      doc.rect(x, y, w, 6, "F");
      x += w;
    }
    y += 11;
    let lx = left;
    for (const p of parts) {
      fill(p.color);
      doc.rect(lx, y - 2.6, 3, 3, "F");
      font(8.5);
      ink(INK);
      const text = `${p.label}: ${p.value}`;
      doc.text(text, lx + 4.5, y);
      lx += doc.getTextWidth(text) + 12;
    }
    y += 8;
  };

  const { student, report: r } = input;
  const studentLine = `Student: ${student.name} | Batch: ${input.batchLabel || "—"}`;

  // ── Header band ──
  fill(NAVY);
  doc.roundedRect(left, 10, width, 22, 3, 3, "F");
  font(16, true);
  doc.setTextColor(255, 255, 255);
  doc.text("INDIVIDUAL STUDENT REPORT", left + 5, 20);
  font(9.5);
  doc.text(`Academic Session ${academicSession(new Date())}`, left + 5, 27);
  font(8);
  doc.text("Karthikeyan Analysis Study Circle", right - 5, 20, { align: "right" });
  const period = input.from || input.to ? `${input.from ? dmy(input.from) : "start"} to ${input.to ? dmy(input.to) : "today"}` : "All time";
  doc.text(`Period: ${period}  |  Generated ${dmy(new Date().toISOString())}`, right - 5, 27, { align: "right" });
  y = 37;

  section("01. STUDENT INFORMATION");
  pairs(["Particulars", "Details"], studentInfoRows(student, input.batchLabel));

  section("02. LIVE CLASS – DATE-WISE ATTENDANCE REGISTER", 44);
  sub(studentLine);
  table(
    [
      { h: "Date", w: 26 },
      { h: "Subject & Topic", w: 78 },
      { h: "Duration", w: 24, right: true },
      { h: "Attended", w: 26, right: true },
      { h: "Status", w: 28, pill: true },
    ],
    r.attendance.map((a) => [
      dmy(a.date, true),
      a.title,
      a.durationMin ? `${a.durationMin} min` : "—",
      `${a.attendedMin} min`,
      a.status,
    ]),
    "No classes in this period.",
  );
  summary("Attendance Summary", [
    { value: String(r.attendanceTotals.present), label: "Present", color: GREEN },
    { value: String(r.attendanceTotals.absent), label: "Absent", color: RED },
    { value: String(r.attendanceTotals.partial), label: "Partial", color: ORANGE },
    { value: `${r.attendanceTotals.totalAttendedMin} Min`, label: "Total Attended", color: INK },
  ]);

  section("03. CBT TEST – DATE-WISE PERFORMANCE REGISTER", 44);
  sub(studentLine);
  table(
    [
      { h: "Date", w: 26 },
      { h: "Test / Topic", w: 80 },
      { h: "Questions", w: 24, right: true },
      { h: "Marks", w: 24, right: true },
      { h: "Status", w: 28, pill: true },
    ],
    r.tests.map((t) => [
      dmy(t.date, true),
      t.title,
      String(t.questions || "—"),
      t.marks == null ? "—" : String(t.marks),
      t.status,
    ]),
    "No tests in this period.",
  );
  summary("Test Summary", [
    { value: String(r.testTotals.attended), label: "Tests Attended", color: GREEN },
    { value: String(r.testTotals.absent), label: "Tests Absent", color: RED },
    { value: String(r.testTotals.totalMarks), label: "Total Marks Obtained", color: INK },
    { value: r.testTotals.averageMarks == null ? "—" : String(r.testTotals.averageMarks), label: "Average Marks", color: INK },
  ]);

  section("04. PERFORMANCE CHARTS", 80);
  shareBar("Class attendance", [
    { label: "Present", value: r.attendanceTotals.present, color: GREEN },
    { label: "Partial", value: r.attendanceTotals.partial, color: ORANGE },
    { label: "Absent", value: r.attendanceTotals.absent, color: RED },
  ]);
  shareBar("CBT tests", [
    { label: "Attended", value: r.testTotals.attended, color: PURPLE },
    { label: "Absent", value: r.testTotals.absent, color: RED },
  ]);
  const scores = testScorePercents(r.tests).slice(-12);
  if (scores.length) {
    const h = 40;
    ensure(h + 22);
    font(9.5, true);
    ink(INK);
    doc.text(`Test scores (%)${scores.length === 12 ? " – last 12 tests" : ""}`, left, y);
    y += 6;
    const slot = width / Math.max(scores.length, 6);
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    for (const mark of [0, 50, 100]) doc.line(left, y + h - (mark / 100) * h, right, y + h - (mark / 100) * h);
    scores.forEach((s, i) => {
      const x = left + i * slot + slot * 0.2;
      const bar = (s.percent / 100) * h;
      fill(PURPLE);
      doc.rect(x, y + h - bar, slot * 0.6, bar, "F");
      font(7.5, true);
      ink(INK);
      doc.text(`${s.percent}%`, x + slot * 0.3, y + h - bar - 1.2, { align: "center" });
      font(7);
      ink(GREY);
      doc.text(dmy(s.date, true), x + slot * 0.3, y + h + 4, { align: "center" });
    });
    y += h + 10;
  }

  section("05. RECORDED CLASS HISTORY", 46);
  pairs(
    ["Particulars", "Details"],
    [
      ["Videos Uploaded", String(r.recorded.uploaded)],
      ["Videos Watched", String(r.recorded.watched)],
      ["Total Watch Duration", formatWatch(r.recorded.totalWatchSeconds)],
      ["Videos Not Watched", String(r.recorded.notWatched)],
    ],
    true,
  );

  section("06. STUDY MATERIAL ACTIVITY", 46);
  pairs(
    ["Activity", "Count"],
    [
      ["Daily Notes Uploaded", String(r.material.notesUploaded)],
      ["Notes Viewed", String(r.material.notesViewed)],
      ["Worksheets Uploaded", String(r.material.worksheetsUploaded)],
      ["Worksheets Completed", String(r.material.worksheetsCompleted)],
    ],
    true,
  );

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p);
    font(7.5);
    ink(GREY);
    doc.text(`${student.name} (${student.studentId})`, left, 290);
    doc.text(`Page ${p} of ${pages}`, right, 290, { align: "right" });
  }
  return doc;
}

export async function downloadStudentReportPdf(input: ReportPdfInput) {
  const safe = input.student.studentId.replace(/[^\w-]+/g, "_") || "student";
  (await buildStudentReportPdf(input)).save(`student-report-${safe}.pdf`);
}

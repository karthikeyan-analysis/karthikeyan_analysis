import type { ResultSummary } from "./resultSummary";

export interface ResultPdfRow {
  rank: number | string;
  studentName: string;
  studentId: string;
  score: number;
  maxMarks?: number;
  percentage?: number | null;
  status: string;
}

export interface ResultPdfParams {
  title: string;
  subtitle: string;
  summary: ResultSummary;
  rows: ResultPdfRow[];
}

/** Top N submitted rows, already ordered by rank. Pure. */
export function topRanked(rows: ResultPdfRow[], n = 5): ResultPdfRow[] {
  return rows.filter((r) => r.status === "submitted").slice(0, n);
}

const fmt = (n: number | null | undefined, suffix = "") =>
  n == null || !Number.isFinite(n) ? "—" : `${Math.round(n * 100) / 100}${suffix}`;

/**
 * Plain jsPDF result sheet: summary line + full rank table. No autotable
 * dependency; paginates manually.
 */
export async function buildResultPdf(params: ResultPdfParams) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const W = 210;
  const left = 14;
  const right = W - 14;
  const bottom = 285;

  let y = 16;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(params.title, left, y);
  y += 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(params.subtitle, left, y);
  doc.setTextColor(0);
  y += 8;

  const s = params.summary;
  const tiles: [string, string][] = [
    ["Students", String(s.students)],
    ["Submitted", String(s.submitted)],
    ["Not completed", String(s.notCompleted)],
    ["Highest", fmt(s.highestScore)],
    ["Average", fmt(s.averageScore)],
    ["Average %", fmt(s.averagePercent, "%")],
  ];
  const tileW = (right - left) / tiles.length;
  tiles.forEach(([label, value], i) => {
    const x = left + i * tileW;
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(label, x, y);
    doc.setTextColor(0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(value, x, y + 6);
    doc.setFont("helvetica", "normal");
  });
  y += 16;

  const cols = [
    { h: "Rank", x: left, w: 14 },
    { h: "Student", x: left + 14, w: 66 },
    { h: "ID", x: left + 80, w: 34 },
    { h: "Score", x: left + 114, w: 30 },
    { h: "%", x: left + 144, w: 20 },
    { h: "Status", x: left + 164, w: 20 },
  ];
  const header = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setFillColor(238, 242, 255);
    doc.rect(left, y - 4.5, right - left, 7, "F");
    cols.forEach((c) => doc.text(c.h, c.x + 1, y));
    doc.setFont("helvetica", "normal");
    y += 7;
  };
  header();

  const clip = (text: string, width: number) => {
    let t = text;
    while (t.length > 1 && doc.getTextWidth(t) > width - 2) t = t.slice(0, -1);
    return t === text ? t : `${t.trimEnd()}…`;
  };

  for (const r of params.rows) {
    if (y > bottom) {
      doc.addPage();
      y = 16;
      header();
    }
    const score =
      r.status === "submitted"
        ? r.maxMarks
          ? `${fmt(r.score)} / ${fmt(r.maxMarks)}`
          : fmt(r.score)
        : "—";
    const cells = [
      String(r.rank),
      r.studentName,
      r.studentId,
      score,
      r.status === "submitted" ? fmt(r.percentage, "%") : "—",
      r.status === "submitted" ? "Submitted" : "Not done",
    ];
    doc.setFontSize(9);
    cells.forEach((t, i) => doc.text(clip(t, cols[i].w), cols[i].x + 1, y));
    doc.setDrawColor(226, 232, 240);
    doc.line(left, y + 2, right, y + 2);
    y += 6.5;
  }

  return doc;
}

export async function downloadResultPdf(
  params: ResultPdfParams,
  filename = "results.pdf",
): Promise<void> {
  (await buildResultPdf(params)).save(filename);
}

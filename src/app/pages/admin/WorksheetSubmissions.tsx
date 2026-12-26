import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import * as XLSX from "xlsx";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Badge } from "../../components/ui/badge";
import { Input } from "../../components/ui/input";
import { Textarea } from "../../components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import { ArrowLeft, Download, Loader2, Save } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { getWorksheet, listSubmissions, saveEvaluation } from "../../features/worksheets/worksheetApi";
import { answeredCount, clampMark, maxMarksOf, totalFromMarks } from "../../features/worksheets/worksheetUtils";
import type { Worksheet, WorksheetSubmission } from "../../features/worksheets/worksheetTypes";

const STATUS_LABEL: Record<string, string> = {
  in_progress: "In progress",
  submitted: "Submitted",
  evaluated: "Evaluated",
};

export default function WorksheetSubmissions() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [ws, setWs] = useState<Worksheet | null>(null);
  const [subs, setSubs] = useState<WorksheetSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    const [w, s] = await Promise.all([getWorksheet(id), listSubmissions(id)]);
    setWs(w);
    setSubs(s);
    setLoading(false);
  };
  useEffect(() => { void load(); }, [id]);

  const current = useMemo(() => subs.find((s) => s.uid === selected) || null, [subs, selected]);

  const open = (s: WorksheetSubmission) => {
    setSelected(s.uid);
    setError(null);
    setRemarks(s.remarks || "");
    const m: Record<string, string> = {};
    ws?.questions.forEach((q) => { m[q.id] = s.marks?.[q.id] != null ? String(s.marks[q.id]) : ""; });
    setMarks(m);
  };

  // Links from the management page jump straight to one student's answers.
  useEffect(() => {
    const uid = params.get("uid");
    const target = uid && !loading ? subs.find((s) => s.uid === uid) : null;
    if (!target) return;
    open(target);
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, ws]);

  if (loading) return <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>;
  if (!ws) return <div className="text-sm text-slate-600">Worksheet not found.</div>;

  const max = maxMarksOf(ws.questions);
  const liveTotal = totalFromMarks(ws.questions, Object.fromEntries(ws.questions.map((q) => [q.id, clampMark(marks[q.id], q.marks)])));

  const save = async () => {
    if (!current || !user) return;
    setSaving(true);
    setError(null);
    try {
      const numeric: Record<string, number> = {};
      ws.questions.forEach((q) => { numeric[q.id] = clampMark(marks[q.id], q.marks); });
      await saveEvaluation({ worksheet: ws, submission: current, marks: numeric, remarks, evaluator: { id: user.id, name: user.name } });
      await load();
      setSelected(null);
    } catch (e: any) {
      setError(e?.message || "Could not save the evaluation.");
    } finally {
      setSaving(false);
    }
  };

  const exportExcel = () => {
    const rows = subs.map((s, i) => ({
      "S.No": i + 1,
      Student: s.studentName,
      "Student ID": s.studentId,
      Status: STATUS_LABEL[s.status] || s.status,
      "Answers uploaded": `${answeredCount(ws.questions, s.answers)}/${ws.questions.length}`,
      "Submitted at": s.submittedAt ? new Date(s.submittedAt).toLocaleString("en-IN") : "",
      Marks: s.status === "evaluated" ? s.totalMarks : "",
      "Max marks": max,
      "Evaluated by": s.evaluatedByName || "",
      "Evaluated at": s.evaluatedAt ? new Date(s.evaluatedAt).toLocaleString("en-IN") : "",
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Submissions");
    XLSX.writeFile(wb, `${ws.title.replace(/[^\w-]+/g, "_")}-submissions.xlsx`);
  };

  if (current) {
    return (
      <div className="space-y-4 max-w-4xl">
        <Button variant="outline" onClick={() => setSelected(null)}><ArrowLeft className="h-4 w-4 mr-1" /> All submissions</Button>
        <div>
          <h1 className="text-lg font-semibold">{ws.title} — {current.studentName}</h1>
          <p className="text-xs text-slate-500">{current.studentId} · {STATUS_LABEL[current.status]}{current.submittedAt ? ` · submitted ${new Date(current.submittedAt).toLocaleString("en-IN")}` : ""}</p>
        </div>
        {ws.questions.map((q, i) => (
          <Card key={q.id}>
            <CardContent className="pt-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="text-sm"><b>Q.{i + 1}</b> {q.text}</div>
                <div className="flex items-center gap-2 shrink-0">
                  <Input className="w-20 h-8" type="number" min={0} max={q.marks} step={0.5} value={marks[q.id] ?? ""} onChange={(e) => setMarks({ ...marks, [q.id]: e.target.value })} />
                  <span className="text-xs text-slate-500">/ {q.marks}</span>
                </div>
              </div>
              {q.imageUrl && <img src={q.imageUrl} alt="" className="max-h-40 rounded border" />}
              {current.answers[q.id]?.url ? (
                <a href={current.answers[q.id].url} target="_blank" rel="noreferrer">
                  <img src={current.answers[q.id].url} alt={`Answer ${i + 1}`} className="max-h-96 rounded border" />
                </a>
              ) : (
                <div className="text-xs text-rose-600">No answer uploaded.</div>
              )}
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardContent className="pt-4 space-y-3">
            <Textarea rows={2} placeholder="Remarks (optional)" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            <div className="flex items-center justify-between">
              <div className="text-sm">Total: <b>{liveTotal}</b> / {max}</div>
              <Button disabled={saving || current.status === "in_progress"} onClick={() => void save()}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
                Save evaluation
              </Button>
            </div>
            {current.status === "in_progress" && <div className="text-xs text-amber-700">The student has not submitted yet; evaluation opens after submission.</div>}
            {error && <div className="text-sm text-rose-600">{error}</div>}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">{ws.title}</h1>
          <p className="text-xs text-slate-500">{ws.subject} · {ws.questions.length} questions · {max} marks</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate("/admin/worksheets")}><ArrowLeft className="h-4 w-4 mr-1" /> Back</Button>
          <Button variant="outline" onClick={exportExcel} disabled={subs.length === 0}><Download className="h-4 w-4 mr-1" /> Excel</Button>
        </div>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">Submissions ({subs.length})</CardTitle></CardHeader>
        <CardContent>
          {subs.length === 0 ? <div className="text-sm text-slate-500">No student has started this worksheet yet.</div> : (
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/80">
                  <TableHead>#</TableHead><TableHead>Student</TableHead><TableHead>ID</TableHead>
                  <TableHead>Answers</TableHead><TableHead>Status</TableHead>
                  <TableHead className="text-right">Marks</TableHead><TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {subs.map((s, i) => (
                  <TableRow key={s.uid}>
                    <TableCell>{i + 1}</TableCell>
                    <TableCell>{s.studentName}</TableCell>
                    <TableCell className="text-xs">{s.studentId}</TableCell>
                    <TableCell>{answeredCount(ws.questions, s.answers)}/{ws.questions.length}</TableCell>
                    <TableCell><Badge variant="secondary" className={s.status === "evaluated" ? "bg-emerald-100 text-emerald-700" : s.status === "submitted" ? "bg-amber-100 text-amber-700" : ""}>{STATUS_LABEL[s.status]}</Badge></TableCell>
                    <TableCell className="text-right">{s.status === "evaluated" ? `${s.totalMarks} / ${s.maxMarks ?? max}` : "—"}</TableCell>
                    <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => open(s)}>{s.status === "evaluated" ? "Review" : "Evaluate"}</Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Badge } from "../../components/ui/badge";
import { Input } from "../../components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import { ClipboardCheck, Edit2, Eye, Loader2, Plus, Trash2 } from "lucide-react";
import { useData } from "../../context/DataContext";
import { deleteWorksheet, listSubmissions, listWorksheetsForAdmin } from "../../features/worksheets/worksheetApi";
import { maxMarksOf, worksheetPhase, worksheetStats, type WorksheetPhase } from "../../features/worksheets/worksheetUtils";
import type { Worksheet, WorksheetSubmission } from "../../features/worksheets/worksheetTypes";
import { cn } from "../../components/ui/utils";

type Counts = { submitted: number; evaluated: number; started: number };

const PHASE_BADGE: Record<WorksheetPhase, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-slate-100 text-slate-700" },
  upcoming: { label: "Upcoming", cls: "bg-indigo-100 text-indigo-700" },
  ongoing: { label: "Ongoing", cls: "bg-emerald-100 text-emerald-700" },
  completed: { label: "Completed", cls: "bg-blue-100 text-blue-700" },
};

export default function WorksheetManagement() {
  const navigate = useNavigate();
  const { batches } = useData();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "evaluation" ? "evaluation" : "all";
  const [list, setList] = useState<Worksheet[]>([]);
  const [counts, setCounts] = useState<Record<string, Counts>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | WorksheetPhase>("all");
  const [subject, setSubject] = useState("");
  const [search, setSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState("");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const all = await listWorksheetsForAdmin();
      setList(all);
      const next: Record<string, Counts> = {};
      await Promise.all(
        all
          .filter((w) => w.status === "published")
          .map(async (w) => {
            const subs: WorksheetSubmission[] = await listSubmissions(w.id).catch(() => []);
            next[w.id] = {
              started: subs.length,
              submitted: subs.filter((s) => s.status === "submitted" || s.status === "evaluated").length,
              evaluated: subs.filter((s) => s.status === "evaluated").length,
            };
          }),
      );
      setCounts(next);
    } catch (e: any) {
      setError(e?.message || "Could not load worksheets.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, []);

  const now = Date.now();
  const pending = (id: string) => (counts[id] ? counts[id].submitted - counts[id].evaluated : 0);
  const pendingTotal = Object.keys(counts).reduce((s, id) => s + pending(id), 0);
  const stats = worksheetStats(list, pendingTotal, now);
  const batchName = (id: string) => batches.find((b) => b.id === id)?.name || id;

  const rows = useMemo(() => {
    return list.filter((w) => {
      if (view === "evaluation" && pending(w.id) === 0) return false;
      if (filter !== "all" && worksheetPhase(w, now) !== filter) return false;
      if (subject && w.subject !== subject) return false;
      if (batchFilter && !w.batchIds.includes(batchFilter)) return false;
      if (search && !`${w.title} ${w.topic}`.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, counts, filter, subject, batchFilter, search, view]);

  const subjects = [...new Set(list.map((w) => w.subject).filter(Boolean))];

  const remove = async (w: Worksheet) => {
    if (!window.confirm(`Delete "${w.title}" and all its submissions? This cannot be undone.`)) return;
    try {
      await deleteWorksheet(w.id);
      setList((l) => l.filter((x) => x.id !== w.id));
    } catch (e: any) {
      alert(e?.message || "Could not delete.");
    }
  };

  const tiles: [string, number, string][] = [
    ["Total Worksheets", stats.total, "text-indigo-700"],
    ["Active", stats.active, "text-emerald-700"],
    ["Completed", stats.completed, "text-blue-700"],
    ["Ongoing Now", stats.ongoing, "text-amber-700"],
    ["Pending Evaluation", stats.pendingEvaluation, "text-rose-700"],
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {view === "evaluation" ? "Worksheet Submissions & Evaluation" : "Worksheet Management"}
          </h1>
          <p className="text-xs text-slate-500">Create worksheets, collect photo answers, evaluate and report.</p>
        </div>
        <Button onClick={() => navigate("/admin/worksheets/new")}>
          <Plus className="h-4 w-4 mr-1" /> Create Worksheet
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {tiles.map(([label, value, cls]) => (
          <div key={label} className="rounded-lg border bg-white px-4 py-3 shadow-sm">
            <div className="text-xs text-slate-500">{label}</div>
            <div className={cn("text-2xl font-semibold", cls)}>{value}</div>
          </div>
        ))}
      </div>

      <Card>
        <CardContent className="pt-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "ongoing", "completed", "upcoming", "draft"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn("rounded-full border px-3 py-1 text-xs", filter === f ? "bg-indigo-600 text-white border-indigo-600" : "bg-white hover:bg-slate-50")}
              >
                {f === "all" ? `All (${list.length})` : PHASE_BADGE[f].label}
              </button>
            ))}
            <div className="ml-auto flex flex-wrap gap-2">
              <select className="h-9 rounded-md border px-2 text-sm" value={subject} onChange={(e) => setSubject(e.target.value)}>
                <option value="">All subjects</option>
                {subjects.map((s) => <option key={s}>{s}</option>)}
              </select>
              <select className="h-9 rounded-md border px-2 text-sm" value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
                <option value="">All batches</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <Input className="h-9 w-48" placeholder="Search worksheet…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          {error && <div className="text-sm text-rose-600">{error}</div>}
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
          ) : rows.length === 0 ? (
            <div className="text-sm text-slate-500">
              {view === "evaluation" ? "Nothing is waiting for evaluation." : "No worksheets found."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/80">
                    <TableHead>#</TableHead>
                    <TableHead>Worksheet</TableHead>
                    <TableHead>Batches</TableHead>
                    <TableHead className="text-right">Questions</TableHead>
                    <TableHead className="text-right">Duration</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Submitted</TableHead>
                    <TableHead className="text-right">To evaluate</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((w, i) => {
                    const phase = PHASE_BADGE[worksheetPhase(w, now)];
                    const c = counts[w.id];
                    return (
                      <TableRow key={w.id}>
                        <TableCell>{i + 1}</TableCell>
                        <TableCell>
                          <div className="font-medium">{w.title}</div>
                          <div className="text-xs text-slate-500">
                            {w.subject}{w.topic ? ` · ${w.topic}` : ""} · {new Date(w.startAtMs).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                          </div>
                          {w.createdByName && <div className="text-[11px] text-slate-400">by {w.createdByName}</div>}
                        </TableCell>
                        <TableCell className="text-xs">{w.batchIds.map(batchName).join(", ")}</TableCell>
                        <TableCell className="text-right">{w.questions.length} <span className="text-xs text-slate-400">({maxMarksOf(w.questions)}m)</span></TableCell>
                        <TableCell className="text-right">{w.durationMinutes} min</TableCell>
                        <TableCell><Badge className={phase.cls} variant="secondary">{phase.label}</Badge></TableCell>
                        <TableCell className="text-right">{c ? `${c.submitted}/${c.started}` : "—"}</TableCell>
                        <TableCell className="text-right">{c ? pending(w.id) : "—"}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button size="icon" variant="ghost" title="Submissions & evaluation" onClick={() => navigate(`/admin/worksheets/${w.id}/submissions`)}>
                            {pending(w.id) > 0 ? <ClipboardCheck className="h-4 w-4 text-rose-600" /> : <Eye className="h-4 w-4" />}
                          </Button>
                          <Button size="icon" variant="ghost" title="Edit" onClick={() => navigate(`/admin/worksheets/${w.id}/edit`)}>
                            <Edit2 className="h-4 w-4" />
                          </Button>
                          <Button size="icon" variant="ghost" title="Delete" className="text-rose-600" onClick={() => void remove(w)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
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
      {view === "evaluation" && (
        <Button variant="link" onClick={() => setParams({})}>Show all worksheets</Button>
      )}
    </div>
  );
}

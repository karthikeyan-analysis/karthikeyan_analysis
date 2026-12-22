import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Badge } from "../../components/ui/badge";
import { Card, CardContent } from "../../components/ui/card";
import { Loader2, FileText, Clock } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { listMySubmissions, listPublishedWorksheetsForBatches } from "../../features/worksheets/worksheetApi";
import { worksheetPhase } from "../../features/worksheets/worksheetUtils";
import type { Worksheet, WorksheetSubmission } from "../../features/worksheets/worksheetTypes";
import { cn } from "../../components/ui/utils";

export default function StudentWorksheets() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [list, setList] = useState<Worksheet[]>([]);
  const [subs, setSubs] = useState<Record<string, WorksheetSubmission>>({});
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"active" | "all">("active");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const batchIds = user.batchIds?.length ? user.batchIds : user.batchId ? [user.batchId] : [];
    (async () => {
      try {
        const ws = await listPublishedWorksheetsForBatches(batchIds);
        setList(ws);
        setSubs(await listMySubmissions(ws, user.id));
      } catch (e: any) {
        setError(e?.message || "Could not load worksheets.");
      } finally {
        setLoading(false);
      }
    })();
  }, [user]);

  const now = Date.now();
  const isActive = (w: Worksheet) => {
    const phase = worksheetPhase(w, now);
    const s = subs[w.id];
    return (phase === "ongoing" || phase === "upcoming") && !(s && s.status !== "in_progress");
  };
  const active = list.filter(isActive);
  const shown = tab === "active" ? active : list;

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Worksheets</h1>
        <p className="text-xs text-slate-500">Solve on paper, then upload a photo of each answer before the timer ends.</p>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => setTab("active")} className={cn("rounded-full border px-4 py-1.5 text-sm", tab === "active" ? "bg-indigo-600 text-white border-indigo-600" : "bg-white")}>
          Active Worksheet ({active.length})
        </button>
        <button type="button" onClick={() => setTab("all")} className={cn("rounded-full border px-4 py-1.5 text-sm", tab === "all" ? "bg-indigo-600 text-white border-indigo-600" : "bg-white")}>
          All Worksheet ({list.length})
        </button>
      </div>
      {loading && <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>}
      {error && <div className="text-sm text-rose-600">{error}</div>}
      {!loading && shown.length === 0 && (
        <div className="rounded-lg border bg-white p-6 text-sm text-slate-500">
          {tab === "active" ? "No active worksheet right now." : "No worksheets yet."}
        </div>
      )}
      {shown.map((w) => {
        const s = subs[w.id];
        const phase = worksheetPhase(w, now);
        let badge = "Upcoming";
        let cls = "bg-indigo-100 text-indigo-700";
        if (s?.status === "evaluated") { badge = `Marks ${s.totalMarks}/${s.maxMarks}`; cls = "bg-emerald-100 text-emerald-700"; }
        else if (s?.status === "submitted") { badge = "Submitted"; cls = "bg-emerald-100 text-emerald-700"; }
        else if (phase === "ongoing") { badge = s ? "Resume" : "Active"; cls = "bg-amber-100 text-amber-700"; }
        else if (phase === "completed") { badge = "Missed"; cls = "bg-rose-100 text-rose-700"; }
        return (
          <Card key={w.id} className="cursor-pointer hover:shadow-md" onClick={() => navigate(`/student/worksheets/${w.id}`)}>
            <CardContent className="pt-5 flex items-center gap-3">
              <div className="rounded-lg bg-emerald-50 p-2"><FileText className="h-6 w-6 text-emerald-600" /></div>
              <div className="min-w-0 flex-1">
                <div className="font-medium truncate">{w.title}</div>
                <div className="text-xs text-slate-500">{w.subject}{w.topic ? ` · ${w.topic}` : ""}</div>
                <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                  <Clock className="h-3 w-3" />
                  {new Date(w.startAtMs).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · {w.durationMinutes} min · {w.questions.length} Q
                </div>
              </div>
              <Badge variant="secondary" className={cls}>{badge}</Badge>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

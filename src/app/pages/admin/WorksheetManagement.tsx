/**
 * Worksheet Management: stat cards, the worksheet list, recent submissions and
 * the Create / Edit panel. `?view=` switches to Submissions, Evaluation, Reports.
 */
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Radio,
  Search,
  Trash2,
  UsersRound,
} from "lucide-react";
import { useData } from "../../context/DataContext";
import { useAuth } from "../../context/AuthContext";
import { KaBadge, KaButton, KaEmpty, KaPanel, KaPills, KaStatCard, kaInput, type BadgeTone } from "../../components/ka/ui";
import WorksheetFormPanel from "../../features/worksheets/WorksheetFormPanel";
import { deleteWorksheet, listSubmissions, listWorksheetsForAdmin, newWorksheetId, saveWorksheet } from "../../features/worksheets/worksheetApi";
import { answeredCount, maxMarksOf, worksheetPhase, worksheetStats, type WorksheetPhase } from "../../features/worksheets/worksheetUtils";
import type { Worksheet, WorksheetSubmission } from "../../features/worksheets/worksheetTypes";
import { subjectOptions } from "../../features/classContent/subjects";
import { cn } from "../../components/ui/utils";

const PHASE: Record<WorksheetPhase, { label: string; tone: BadgeTone }> = {
  draft: { label: "Draft", tone: "gray" },
  upcoming: { label: "Active", tone: "purple" },
  ongoing: { label: "Ongoing", tone: "green" },
  completed: { label: "Completed", tone: "green" },
};

type Tab = "all" | "active" | "ongoing" | "completed";

const when = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }).toUpperCase();
const dateTime = (iso?: string) => (iso ? `${when(Date.parse(iso))}, ${clock(Date.parse(iso))}` : "—");

interface Row {
  ws: Worksheet;
  sub: WorksheetSubmission;
}

export default function WorksheetManagement() {
  const navigate = useNavigate();
  const { id: routeId } = useParams();
  const { batches } = useData();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const view = params.get("view") || "all";

  const [list, setList] = useState<Worksheet[]>([]);
  const [subs, setSubs] = useState<Record<string, WorksheetSubmission[]>>({});
  const [loading, setLoading] = useState(true);
  const [batchFilter, setBatchFilter] = useState("");
  const [subject, setSubject] = useState("");
  const [status, setStatus] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");

  const load = async () => {
    try {
      const all = await listWorksheetsForAdmin();
      const next: Record<string, WorksheetSubmission[]> = {};
      await Promise.all(
        all
          .filter((w) => w.status === "published")
          .map(async (w) => {
            next[w.id] = await listSubmissions(w.id).catch(() => []);
          }),
      );
      setList(all);
      setSubs(next);
    } catch (e: any) {
      toast.error(e?.message || "Could not load worksheets.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const now = Date.now();
  const needle = search.trim().toLowerCase();
  const batchName = (id: string) => batches.find((b) => b.id === id)?.name || id;
  const inBatch = useMemo(() => (batchFilter ? list.filter((w) => w.batchIds.includes(batchFilter)) : list), [list, batchFilter]);
  const pendingIn = (w: Worksheet) => (subs[w.id] || []).filter((s) => s.status === "submitted").length;
  const stats = worksheetStats(inBatch, inBatch.reduce((n, w) => n + pendingIn(w), 0), now);

  const phaseOk = (w: Worksheet, key: string) => {
    const phase = worksheetPhase(w, now);
    if (!key || key === "all") return true;
    if (key === "active") return phase === "upcoming" || phase === "ongoing";
    return phase === key;
  };

  const rows = inBatch.filter(
    (w) =>
      phaseOk(w, tab) &&
      phaseOk(w, status) &&
      (!subject || w.subject === subject) &&
      // The search box also finds worksheets by the name of a student who answered.
      (!needle || `${w.title} ${w.topic}`.toLowerCase().includes(needle) || (subs[w.id] || []).some((s) => s.studentName.toLowerCase().includes(needle))),
  );

  const submissionRows: Row[] = inBatch
    .flatMap((ws) => (subs[ws.id] || []).filter((s) => s.status !== "in_progress").map((sub) => ({ ws, sub })))
    .filter(({ ws, sub }) => (!subject || ws.subject === subject) && (!needle || `${sub.studentName} ${sub.studentId} ${ws.title}`.toLowerCase().includes(needle)))
    .sort((a, b) => (b.sub.submittedAt || "").localeCompare(a.sub.submittedAt || ""));

  const remove = async (w: Worksheet) => {
    if (!window.confirm(`Delete "${w.title}" and all its submissions? This cannot be undone.`)) return;
    try {
      await deleteWorksheet(w.id);
      toast.success("Worksheet deleted");
      if (routeId === w.id) navigate("/admin/worksheets");
      await load();
    } catch (e: any) {
      toast.error(e?.message || "Could not delete.");
    }
  };

  const duplicate = async (w: Worksheet) => {
    try {
      const { createdAt: _c, updatedAt: _u, publishedAt: _p, ...copy } = w;
      await saveWorksheet({ ...copy, id: newWorksheetId(), title: `${w.title} (Copy)`, status: "draft", createdBy: user?.id, createdByName: user?.name }, true);
      toast.success("Copied as a draft");
      await load();
    } catch (e: any) {
      toast.error(e?.message || "Could not copy.");
    }
  };

  const open = (w: Worksheet, uid?: string) => navigate(`/admin/worksheets/${w.id}/submissions${uid ? `?uid=${uid}` : ""}`);

  const submissionTable = (items: Row[], action: boolean) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[12px]">
        <thead className="bg-[#F6F4FD] text-[11px] font-bold text-slate-600">
          <tr>
            <th className="px-3 py-2">Student Name</th>
            <th className="px-3 py-2">Worksheet</th>
            <th className="px-3 py-2">Submitted On</th>
            <th className="px-3 py-2">Answers</th>
            <th className="px-3 py-2">Status</th>
            {action && <th className="px-3 py-2 text-right">Marks</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map(({ ws, sub }) => (
            <tr key={`${ws.id}-${sub.uid}`} className="cursor-pointer hover:bg-ka-lav/40" onClick={() => open(ws, sub.uid)}>
              <td className="px-3 py-2 font-semibold text-ka-ink">
                <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-ka-purple text-[10px] font-bold text-white">{sub.studentName.slice(0, 1)}</span>
                {sub.studentName}
              </td>
              <td className="px-3 py-2">{ws.title}</td>
              <td className="px-3 py-2">{dateTime(sub.submittedAt)}</td>
              <td className="px-3 py-2">
                {answeredCount(ws.questions, sub.answers)} / {ws.questions.length}
              </td>
              <td className="px-3 py-2">
                <KaBadge tone={sub.status === "evaluated" ? "blue" : "green"}>{sub.status === "evaluated" ? "Evaluated" : "Submitted"}</KaBadge>
              </td>
              {action && (
                <td className="px-3 py-2 text-right">
                  {sub.status === "evaluated" ? (
                    <b>
                      {sub.totalMarks} / {sub.maxMarks ?? maxMarksOf(ws.questions)}
                    </b>
                  ) : (
                    <span className="font-bold text-ka-purple underline">Evaluate</span>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const report = inBatch
    .filter((w) => w.status === "published" && (!subject || w.subject === subject) && (!needle || w.title.toLowerCase().includes(needle)))
    .map((w) => {
      const all = subs[w.id] || [];
      const marks = all.filter((s) => s.status === "evaluated").map((s) => s.totalMarks || 0);
      return {
        ws: w,
        started: all.length,
        submitted: all.filter((s) => s.status !== "in_progress").length,
        evaluated: marks.length,
        max: maxMarksOf(w.questions),
        average: marks.length ? Math.round((marks.reduce((a, b) => a + b, 0) / marks.length) * 100) / 100 : null,
        highest: marks.length ? Math.max(...marks) : null,
        lowest: marks.length ? Math.min(...marks) : null,
      };
    });

  const exportReport = () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.json_to_sheet(
        report.map((r) => ({
          Worksheet: r.ws.title,
          Subject: r.ws.subject,
          Batches: r.ws.batchIds.map(batchName).join(", "),
          Date: when(r.ws.startAtMs),
          Started: r.started,
          Submitted: r.submitted,
          Evaluated: r.evaluated,
          "Max marks": r.max,
          Average: r.average ?? "",
          Highest: r.highest ?? "",
          Lowest: r.lowest ?? "",
        })),
      ),
      "Worksheets",
    );
    XLSX.writeFile(book, "worksheet-report.xlsx");
  };

  const action = (label: string, Icon: typeof Eye, onClick: () => void, cls = "text-[#1D4ED8] hover:bg-[#EEF4FF]") => (
    <button type="button" title={label} aria-label={label} className={cn("rounded p-1.5", cls)} onClick={onClick}>
      <Icon className="h-4 w-4" />
    </button>
  );

  const subjects = subjectOptions(batches);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <select aria-label="Batch" className={cn(kaInput, "w-52 font-bold")} value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
          <option value="">Batch : All</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              Batch : {b.name}
            </option>
          ))}
        </select>
        <div className="relative w-64">
          <input className={cn(kaInput, "pr-9")} placeholder="Search student, worksheet..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <Search className="absolute right-3 top-2.5 h-4 w-4 text-slate-500" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KaStatCard icon={FileText} label="Total Worksheets" value={stats.total} />
        <KaStatCard icon={CheckCircle2} label="Active" value={stats.active} tone="green" />
        <KaStatCard icon={FileCheck2} label="Completed" value={stats.completed} tone="blue" />
        <KaStatCard icon={Clock} label="Ongoing Now" value={stats.ongoing} tone="orange" />
        <KaStatCard icon={UsersRound} label="Pending Evaluation" value={stats.pendingEvaluation} tone="violet" />
      </div>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </p>
      ) : view === "submissions" || view === "evaluation" ? (
        <KaPanel title={view === "evaluation" ? "Waiting for Evaluation" : "All Submissions"} icon={ClipboardList} tone="tint">
          {(() => {
            const items = view === "evaluation" ? submissionRows.filter((r) => r.sub.status === "submitted") : submissionRows;
            return items.length ? submissionTable(items, true) : <KaEmpty icon={ClipboardList} title={view === "evaluation" ? "Nothing is waiting for evaluation" : "No submissions yet"} />;
          })()}
        </KaPanel>
      ) : view === "reports" ? (
        <KaPanel
          title="Worksheet Reports"
          icon={BarChart3}
          tone="tint"
          action={
            <KaButton size="sm" variant="success" icon={Download} disabled={!report.length} onClick={exportReport}>
              Excel
            </KaButton>
          }
        >
          {report.length === 0 ? (
            <KaEmpty icon={BarChart3} title="No published worksheet yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="bg-[#F6F4FD] text-[11px] font-bold text-slate-600">
                  <tr>
                    {["Worksheet", "Date", "Started", "Submitted", "Evaluated", "Average", "Highest", "Lowest"].map((h) => (
                      <th key={h} className="px-3 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.map((r) => (
                    <tr key={r.ws.id} className="cursor-pointer hover:bg-ka-lav/40" onClick={() => open(r.ws)}>
                      <td className="px-3 py-2 font-bold text-ka-ink">{r.ws.title}</td>
                      <td className="px-3 py-2">{when(r.ws.startAtMs)}</td>
                      <td className="px-3 py-2">{r.started}</td>
                      <td className="px-3 py-2">{r.submitted}</td>
                      <td className="px-3 py-2">{r.evaluated}</td>
                      <td className="px-3 py-2 font-bold">{r.average == null ? "—" : `${r.average} / ${r.max}`}</td>
                      <td className="px-3 py-2">{r.highest ?? "—"}</td>
                      <td className="px-3 py-2">{r.lowest ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </KaPanel>
      ) : (
        <div className="grid items-start gap-4 2xl:grid-cols-[1fr_520px] xl:grid-cols-[1fr_440px]">
          <div className="min-w-0 space-y-4">
            <KaPanel
              title="All Worksheets"
              action={
                <KaButton size="sm" icon={Plus} onClick={() => navigate("/admin/worksheets/new")}>
                  Create Worksheet
                </KaButton>
              }
            >
              <KaPills
                value={tab}
                onChange={(v) => setTab(v as Tab)}
                options={(["all", "active", "ongoing", "completed"] as const).map((t) => ({
                  value: t,
                  label: `${t === "all" ? "All" : t[0].toUpperCase() + t.slice(1)} (${inBatch.filter((w) => phaseOk(w, t)).length})`,
                }))}
              />
              <div className="my-3 grid gap-2 sm:grid-cols-3">
                {[
                  { label: "Subject", value: subject, set: setSubject, all: "All Subjects", options: subjects.map((s) => [s, s]) },
                  { label: "Batch", value: batchFilter, set: setBatchFilter, all: "All Batches", options: batches.map((b) => [b.id, b.name]) },
                  {
                    label: "Status",
                    value: status,
                    set: setStatus,
                    all: "All Status",
                    options: [
                      ["draft", "Draft"],
                      ["upcoming", "Active"],
                      ["ongoing", "Ongoing"],
                      ["completed", "Completed"],
                    ],
                  },
                ].map((f) => (
                  <label key={f.label} className="block">
                    <span className="mb-1 block text-[11px] font-bold text-slate-700">{f.label}</span>
                    <select className={kaInput} value={f.value} onChange={(e) => f.set(e.target.value)}>
                      <option value="">{f.all}</option>
                      {f.options.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              {rows.length === 0 ? (
                <KaEmpty icon={FileText} title="No worksheets found" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[12px]">
                    <thead className="bg-[#F6F4FD] text-[11px] font-bold text-slate-600">
                      <tr>
                        <th className="px-2 py-2">#</th>
                        <th className="px-2 py-2">Worksheet Details</th>
                        <th className="px-2 py-2">Questions</th>
                        <th className="px-2 py-2">Duration</th>
                        <th className="px-2 py-2">Status</th>
                        <th className="px-2 py-2 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((w, i) => {
                        const phase = worksheetPhase(w, now);
                        return (
                          <tr key={w.id} className={cn(routeId === w.id && "bg-ka-lav/50")}>
                            <td className="px-2 py-2 font-bold">{i + 1}</td>
                            <td className="px-2 py-2">
                              <p className="font-bold text-ka-ink">{w.title}</p>
                              <p className="text-[11px] text-slate-500">
                                {when(w.startAtMs)} | {clock(w.startAtMs)}
                                {w.createdByName ? ` · ${w.createdByName}` : ""}
                              </p>
                            </td>
                            <td className="px-2 py-2">{w.questions.length}</td>
                            <td className="whitespace-nowrap px-2 py-2">{w.durationMinutes} Mins</td>
                            <td className="px-2 py-2">
                              <KaBadge tone={PHASE[phase].tone}>
                                {phase === "ongoing" && <Radio className="h-3 w-3" />}
                                {PHASE[phase].label}
                              </KaBadge>
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 text-center">
                              {action("View submissions", Eye, () => open(w))}
                              {phase !== "completed" && action("Edit", Pencil, () => navigate(`/admin/worksheets/${w.id}/edit`), "text-[#1D4ED8] hover:bg-[#EEF4FF]")}
                              {(phase === "ongoing" || phase === "upcoming") && action("Copy", Copy, () => void duplicate(w))}
                              {phase === "completed" && action("Analytics", BarChart3, () => navigate("/admin/worksheets?view=reports"))}
                              {action("Delete", Trash2, () => void remove(w), "text-red-600 hover:bg-red-50")}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </KaPanel>

            <KaPanel
              title="Recent Submissions"
              icon={ClipboardList}
              action={
                <button type="button" className="flex items-center gap-1 text-xs font-bold text-ka-purple" onClick={() => navigate("/admin/worksheets?view=submissions")}>
                  View All <ArrowRight className="h-3.5 w-3.5" />
                </button>
              }
            >
              {submissionRows.length ? submissionTable(submissionRows.slice(0, 5), false) : <KaEmpty icon={ClipboardList} title="No submissions yet" />}
            </KaPanel>
          </div>

          <WorksheetFormPanel
            worksheetId={routeId}
            defaultBatchId={batchFilter || batches[0]?.id}
            onSaved={() => {
              void load();
              if (routeId) navigate("/admin/worksheets");
            }}
            onCancel={() => navigate("/admin/worksheets")}
          />
        </div>
      )}
    </div>
  );
}

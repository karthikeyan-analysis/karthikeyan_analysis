import { useMemo, useState } from "react";
import { Link } from "react-router";
import { BarChart3, ClipboardList, FileBarChart, Search, TrendingUp, Users } from "lucide-react";
import { useData } from "../../context/DataContext";
import { KaBadge, KaEmpty, KaPanel, KaStatCard, kaInput } from "../../components/ka/ui";
import { studentBelongsToBatch } from "../../features/students/studentBatchUtils";
import { cn } from "../../components/ui/utils";

const REPORTS = [
  { to: "/admin/reports/student-tests", icon: ClipboardList, title: "Student Test Reports", text: "Batch and test wise marks, with Excel export." },
  { to: "/admin/tests/analytics", icon: TrendingUp, title: "Test Analytics", text: "Performance across all CBT tests." },
  { to: "/admin/worksheets?view=reports", icon: BarChart3, title: "Worksheet Reports", text: "Submissions and scores per worksheet." },
];

export default function ReportsHubPage() {
  const { students, batches } = useData();
  const [batchId, setBatchId] = useState("all");
  const [search, setSearch] = useState("");

  const needle = search.trim().toLowerCase();
  const shown = useMemo(
    () =>
      students
        .filter((s) => batchId === "all" || studentBelongsToBatch(s, batchId))
        .filter((s) => !needle || [s.name, s.studentId, s.email].some((v) => (v || "").toLowerCase().includes(needle)))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [students, batchId, needle],
  );
  const batchNames = (s: (typeof students)[number]) =>
    batches.filter((b) => studentBelongsToBatch(s, b.id)).map((b) => b.name).join(", ");

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <KaStatCard icon={Users} label="Students" value={students.length} />
        <KaStatCard icon={Users} label="Active Students" value={students.filter((s) => s.status === "active").length} tone="green" />
        <KaStatCard icon={FileBarChart} label="Batches" value={batches.length} tone="blue" />
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {REPORTS.map((r) => (
          <Link key={r.to} to={r.to} className="flex items-center gap-3 rounded-2xl border border-[#E6E2F6] bg-white p-4 shadow-sm transition hover:border-ka-purple">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ka-lav text-ka-purple">
              <r.icon className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-extrabold text-ka-ink">{r.title}</span>
              <span className="block text-xs text-slate-500">{r.text}</span>
            </span>
          </Link>
        ))}
      </div>

      <KaPanel title="Individual Student Report" icon={FileBarChart} tone="tint">
        <div className="mb-3 flex flex-wrap gap-3">
          <select aria-label="Batch" className={cn(kaInput, "w-56")} value={batchId} onChange={(e) => setBatchId(e.target.value)}>
            <option value="all">All batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <div className="relative min-w-52 flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input className={cn(kaInput, "pl-9")} placeholder="Search name, ID or email..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
        {shown.length === 0 ? (
          <KaEmpty icon={Users} title="No student matches" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#F6F4FD] text-[11px] uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-3 py-2">Student ID</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Batch</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.slice(0, 300).map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2 font-semibold">{s.studentId}</td>
                    <td className="px-3 py-2">{s.name}</td>
                    <td className="px-3 py-2 text-slate-600">{batchNames(s) || "—"}</td>
                    <td className="px-3 py-2">
                      <KaBadge tone={s.status === "active" ? "green" : "gray"}>{s.status === "active" ? "Active" : "Inactive"}</KaBadge>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Link to={`/admin/students/${s.id}/report`} className="inline-flex rounded-lg border border-ka-purple/60 px-3 py-1.5 text-xs font-bold text-ka-purple hover:bg-ka-lav">
                        View / Download
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length > 300 && <p className="pt-2 text-center text-xs text-slate-500">Showing 300 of {shown.length}. Search to narrow the list.</p>}
          </div>
        )}
      </KaPanel>
    </div>
  );
}

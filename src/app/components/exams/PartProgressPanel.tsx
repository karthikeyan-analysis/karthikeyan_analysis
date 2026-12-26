import { BarChart3, Check } from "lucide-react";
import { KaBadge, KaPanel } from "../ka/ui";
import { partProgress } from "../../features/exams/structureUtils";
import type { ExamPart } from "../../features/exams/types";

/** "Questions Added – Part Wise": progress of each part against its target. */
export default function PartProgressPanel({
  parts,
  addedByPart,
  totalAdded,
  plannedTotal,
}: {
  parts?: ExamPart[];
  addedByPart: Record<string, number>;
  totalAdded: number;
  plannedTotal?: number;
}) {
  const rows = parts?.length
    ? [...parts]
        .sort((a, b) => a.order - b.order)
        .map((p, i) => ({ key: p.id, letter: String.fromCharCode(65 + i), name: p.label, added: addedByPart[p.id] || 0, target: p.targetQuestions || 0 }))
    : [{ key: "all", letter: "A", name: "All questions", added: totalAdded, target: plannedTotal || 0 }];

  return (
    <KaPanel title="Questions Added – Part Wise" icon={BarChart3} tone="tint" bodyClassName="p-0">
      <table className="w-full text-left text-xs">
        <thead className="bg-[#F6F4FD] text-[11px] font-bold text-slate-600">
          <tr>
            <th className="px-3 py-2">Part</th>
            <th className="px-3 py-2">Part Name</th>
            <th className="px-3 py-2">Questions Added</th>
            <th className="px-3 py-2">Target</th>
            <th className="px-3 py-2">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => {
            const status = partProgress(r.added, r.target);
            const pct = r.target > 0 ? Math.min(100, Math.round((r.added / r.target) * 100)) : r.added ? 100 : 0;
            return (
              <tr key={r.key}>
                <td className="px-3 py-2 font-extrabold">{r.letter}</td>
                <td className="px-3 py-2 font-semibold">{r.name}</td>
                <td className="px-3 py-2">
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-24 overflow-hidden rounded-full bg-ka-lav">
                      <span className="block h-full rounded-full bg-ka-purple" style={{ width: `${pct}%` }} />
                    </span>
                    <b className="text-ka-purple">{r.added}</b>
                  </span>
                </td>
                <td className="px-3 py-2">{r.target || "—"}</td>
                <td className="px-3 py-2">
                  <KaBadge tone={status === "completed" ? "green" : status === "over" && r.target ? "orange" : "gray"}>
                    {status === "completed" ? (
                      <>
                        <Check className="h-3 w-3" /> Completed
                      </>
                    ) : !r.target ? (
                      "No target"
                    ) : status === "over" ? (
                      `Over by ${r.added - r.target}`
                    ) : (
                      `${r.target - r.added} to go`
                    )}
                  </KaBadge>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </KaPanel>
  );
}

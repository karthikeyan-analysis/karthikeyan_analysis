import { Check } from "lucide-react";
import { cn } from "../ui/utils";

/** Tick-the-batches list of wizard step 1, with "Selected: N Batches" underneath. */
export default function BatchCheckList({
  batches,
  selected,
  onChange,
}: {
  batches: { id: string; name: string }[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const all = batches.length > 0 && batches.every((b) => selected.includes(b.id));
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <div className="rounded-lg border border-[#DDD8F3] p-2">
      {batches.length === 0 ? (
        <p className="p-2 text-sm text-slate-500">No batches yet. Create a batch under Batch Management first.</p>
      ) : (
        <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto">
          {batches.map((b) => {
            const on = selected.includes(b.id);
            return (
              <li key={b.id}>
                <label className={cn("flex cursor-pointer items-center gap-3 rounded-md px-2 py-2", on && "bg-ka-lav")}>
                  <input type="checkbox" className="peer sr-only" checked={on} onChange={() => toggle(b.id)} />
                  <span
                    className={cn(
                      "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-ka-purple/40",
                      on ? "border-ka-purple bg-ka-purple text-white" : "border-slate-300 bg-white",
                    )}
                  >
                    {on && <Check className="h-3.5 w-3.5" strokeWidth={3.5} />}
                  </span>
                  <span className="text-sm font-semibold text-ka-ink">{b.name}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex items-center justify-between gap-2 px-2 pt-2 text-xs">
        <button
          type="button"
          className="font-semibold text-slate-500 hover:text-ka-purple"
          onClick={() => onChange(all ? [] : batches.map((b) => b.id))}
          disabled={batches.length === 0}
        >
          {all ? "Clear all" : "Select all batches"}
        </button>
        <span className="text-slate-600">
          <b className="text-ka-purple">Selected: {selected.length}</b> Batch{selected.length === 1 ? "" : "es"}
        </span>
      </div>
    </div>
  );
}

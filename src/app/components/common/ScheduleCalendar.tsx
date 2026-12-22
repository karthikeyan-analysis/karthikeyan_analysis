import { useMemo, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addMonths, dayKey, groupByDay, monthGrid } from "../../features/portal/calendarUtils";
import { cn } from "../ui/utils";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Month calendar with a day list, used for CBT test and live class schedules.
 * Days that have items show a dot; today is outlined; the selected day lists its items.
 */
export default function ScheduleCalendar<T>({
  items,
  getDate,
  renderItem,
  emptyText = "Nothing scheduled",
  dotLabel = "Scheduled",
}: {
  items: T[];
  getDate: (item: T) => Date | null;
  renderItem: (item: T) => ReactNode;
  emptyText?: string;
  dotLabel?: string;
}) {
  const today = new Date();
  const [{ year, month }, setView] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [selected, setSelected] = useState(dayKey(today));

  const byDay = useMemo(() => groupByDay(items, getDate), [items, getDate]);
  const weeks = useMemo(() => monthGrid(year, month), [year, month]);
  const todayKey = dayKey(today);
  const dayItems = byDay[selected] || [];
  const selectedDate = new Date(`${selected}T00:00:00`);

  return (
    <div className="grid gap-4 md:grid-cols-[320px_1fr]">
      <div className="rounded-xl border bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <button type="button" aria-label="Previous month" className="rounded p-1 hover:bg-slate-100" onClick={() => setView((v) => addMonths(v.year, v.month, -1))}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="text-sm font-semibold">
            {new Date(year, month, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
          </div>
          <button type="button" aria-label="Next month" className="rounded p-1 hover:bg-slate-100" onClick={() => setView((v) => addMonths(v.year, v.month, 1))}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-7 text-center text-[11px] text-slate-500">
          {WEEKDAYS.map((d) => <div key={d} className="py-1">{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-y-1 text-center text-sm">
          {weeks.flat().map((c) => {
            const has = (byDay[c.key]?.length || 0) > 0;
            const isSel = c.key === selected;
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => setSelected(c.key)}
                className={cn(
                  "relative mx-auto flex h-9 w-9 items-center justify-center rounded-full",
                  !c.inMonth && "text-slate-300",
                  c.key === todayKey && !isSel && "ring-1 ring-indigo-400",
                  isSel ? "bg-indigo-600 text-white" : "hover:bg-slate-100",
                )}
              >
                {c.date.getDate()}
                {has && <span className={cn("absolute bottom-1 h-1 w-1 rounded-full", isSel ? "bg-white" : "bg-indigo-500")} />}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-indigo-500" /> {dotLabel}</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full ring-1 ring-indigo-400" /> Today</span>
        </div>
      </div>

      <div className="rounded-xl border bg-white p-3">
        <div className="mb-2 text-sm font-semibold text-indigo-800">
          {selectedDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", weekday: "long" })}
          {selected === todayKey ? " (Today)" : ""}
        </div>
        {dayItems.length === 0 ? (
          <div className="text-sm text-slate-500">{emptyText}</div>
        ) : (
          <div className="space-y-2">{dayItems.map((it, i) => <div key={i}>{renderItem(it)}</div>)}</div>
        )}
      </div>
    </div>
  );
}

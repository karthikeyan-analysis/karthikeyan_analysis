/**
 * Building blocks that match the client's mock-ups (navy + purple, soft lavender
 * panels). Used by the admin and mentor pages.
 */
import type { ButtonHTMLAttributes, ComponentType, ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { dayKey, monthGrid } from "../../features/portal/calendarUtils";
import { cn } from "../ui/utils";

type Icon = ComponentType<{ className?: string }>;

export const kaInput =
  "h-9 w-full rounded-lg border border-[#DDD8F3] bg-white px-3 text-[13px] font-medium text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400 focus:border-ka-purple focus:ring-2 focus:ring-ka-purple/20 disabled:bg-slate-50";

export function KaPanel({
  title,
  icon: IconCmp,
  action,
  children,
  className,
  bodyClassName,
  tone = "plain",
}: {
  title?: ReactNode;
  icon?: Icon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** "tint" paints the header lavender, "navy" paints it dark (side forms). */
  tone?: "plain" | "tint" | "navy";
}) {
  return (
    <section className={cn("overflow-hidden rounded-2xl border border-[#E6E2F6] bg-white shadow-sm", className)}>
      {(title || action) && (
        <header
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 px-4 py-3",
            tone === "tint" && "bg-ka-lav",
            tone === "navy" && "bg-ka-navy text-white",
          )}
        >
          <h2 className={cn("flex items-center gap-2 text-[15px] font-bold", tone === "navy" ? "text-white" : "text-ka-ink")}>
            {IconCmp && <IconCmp className={cn("h-5 w-5", tone === "navy" ? "text-white" : "text-ka-purple")} />}
            {title}
          </h2>
          {action}
        </header>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

const BUTTONS = {
  primary: "bg-gradient-to-r from-ka-violet to-ka-purple text-white shadow-sm hover:brightness-110",
  outline: "border border-ka-purple/60 bg-white text-ka-purple hover:bg-ka-lav",
  soft: "bg-[#F1F0F7] text-slate-800 hover:bg-[#E7E5F2]",
  blue: "border border-[#2563EB]/60 bg-[#EEF4FF] text-[#1D4ED8] hover:bg-[#E2ECFF]",
  danger: "bg-red-600 text-white hover:bg-red-700",
  success: "bg-green-600 text-white hover:bg-green-700",
} as const;

export function KaButton({
  variant = "primary",
  size = "md",
  icon: IconCmp,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof BUTTONS;
  size?: "sm" | "md" | "lg";
  icon?: Icon;
}) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition disabled:pointer-events-none disabled:opacity-50",
        size === "sm" && "h-8 px-3 text-xs",
        size === "md" && "h-9 px-4 text-[13px]",
        size === "lg" && "h-11 px-6 text-sm",
        BUTTONS[variant],
        className,
      )}
    >
      {IconCmp && <IconCmp className="h-4 w-4" />}
      {children}
    </button>
  );
}

export function KaField({ label, required, hint, children, className }: { label: ReactNode; required?: boolean; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1 block text-[12px] font-bold text-slate-800">
        {label}
        {required && <span className="ml-0.5 text-red-600">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

const BADGES = {
  green: "bg-[#DCFCE7] text-[#15803D]",
  red: "bg-[#FEE2E2] text-[#DC2626]",
  orange: "bg-[#FFEDD5] text-[#C2410C]",
  purple: "bg-[#EDE5FF] text-[#5B21B6]",
  blue: "bg-[#E3F0FF] text-[#1565D8]",
  gray: "bg-slate-100 text-slate-700",
} as const;

export type BadgeTone = keyof typeof BADGES;

export function KaBadge({ tone = "gray", children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold", BADGES[tone], className)}>
      {children}
    </span>
  );
}

export function KaPills<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-full px-4 py-1.5 text-xs font-bold transition",
            value === o.value ? "bg-ka-purple text-white shadow-sm" : "bg-[#F3F1FB] text-slate-700 hover:bg-ka-lav",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const STATS = {
  purple: ["bg-[#F3EEFF]", "bg-[#6D28D9]"],
  green: ["bg-[#EAF9EF]", "bg-[#16A34A]"],
  blue: ["bg-[#EAF2FF]", "bg-[#1D5FD6]"],
  orange: ["bg-[#FFF3E6]", "bg-[#F59E0B]"],
  red: ["bg-[#FEECEC]", "bg-[#DC2626]"],
  violet: ["bg-[#F4EFFD]", "bg-[#8B5CF6]"],
} as const;

export function KaStatCard({ icon: IconCmp, label, value, tone = "purple" }: { icon: Icon; label: string; value: ReactNode; tone?: keyof typeof STATS }) {
  const [bg, chip] = STATS[tone];
  return (
    <div className={cn("flex items-center gap-3 rounded-xl p-3.5", bg)}>
      <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white", chip)}>
        <IconCmp className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[12px] font-semibold text-slate-700">{label}</p>
        <p className="text-2xl font-extrabold leading-tight text-ka-ink">{value}</p>
      </div>
    </div>
  );
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The month picker on the schedule pages: selected day in purple, a dot under days with items. */
export function KaMonthCalendar({
  year,
  month,
  selected,
  onSelect,
  onMonth,
  markedDays,
  legend,
  markColor = "#4C1DB5",
}: {
  year: number;
  month: number;
  selected: string;
  onSelect: (key: string) => void;
  onMonth: (delta: number) => void;
  markedDays: Set<string>;
  legend: { color: string; label: string }[];
  markColor?: string;
}) {
  const todayKey = dayKey(new Date());
  return (
    <div className="rounded-xl border border-[#E6E2F6] bg-white p-3">
      <div className="mb-2 flex items-center justify-between px-1">
        <button type="button" aria-label="Previous month" className="rounded p-1 hover:bg-ka-lav" onClick={() => onMonth(-1)}>
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-sm font-bold text-ka-ink">
          {new Date(year, month, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
        </span>
        <button type="button" aria-label="Next month" className="rounded p-1 hover:bg-ka-lav" onClick={() => onMonth(1)}>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-slate-500">
        {WEEKDAYS.map((d) => (
          <span key={d} className="py-1">
            {d}
          </span>
        ))}
      </div>
      {monthGrid(year, month).map((week) => (
        <div key={week[0].key} className="grid grid-cols-7 text-center">
          {week.map((cell) => {
            const isSelected = cell.key === selected;
            const marked = markedDays.has(cell.key);
            return (
              <button
                key={cell.key}
                type="button"
                onClick={() => onSelect(cell.key)}
                aria-pressed={isSelected}
                className={cn(
                  "relative mx-auto my-0.5 flex h-8 w-8 flex-col items-center justify-center rounded-lg text-[12px] font-semibold",
                  !cell.inMonth && "invisible",
                  isSelected ? "bg-ka-purple text-white" : "text-slate-800 hover:bg-ka-lav",
                  !isSelected && cell.key === todayKey && "ring-1 ring-ka-purple",
                )}
              >
                {cell.date.getDate()}
                {marked && <span className="absolute bottom-0.5 h-1.5 w-1.5 rounded-full" style={{ background: isSelected ? "#fff" : markColor }} />}
              </button>
            );
          })}
        </div>
      ))}
      <div className="mt-2 flex gap-4 border-t border-slate-100 px-1 pt-2 text-[11px] font-semibold text-slate-600">
        {legend.map((l) => (
          <span key={l.label} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: l.color }} />
            {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function KaEmpty({ icon: IconCmp, title, children }: { icon?: Icon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      {IconCmp && <IconCmp className="h-9 w-9 text-slate-300" />}
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      {children && <div className="text-xs text-slate-500">{children}</div>}
    </div>
  );
}

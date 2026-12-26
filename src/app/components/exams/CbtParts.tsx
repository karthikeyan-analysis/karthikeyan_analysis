import { useState, type ReactNode } from "react";
import { Check, Delete, Keyboard, type LucideIcon } from "lucide-react";
import bannerImage from "../../../banner.jpeg";
import StudentPhotoImage from "../StudentPhotoImage";
import { cn } from "../ui/utils";
import type { CbtPaletteStatus } from "../../features/exams/cbtSummary";

/** Tamil-friendly stack used on every CBT screen. */
export const CBT_FONT =
  'font-["Noto_Sans_Tamil","Nirmala_UI","Latha","Hind_Madurai","Inter",system-ui,sans-serif]';

export function initialsFromName(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0] + parts[parts.length - 1]![0]).toUpperCase();
}

/** Stable seat label ("C001"…) derived from the candidate and the test. */
export function cbtSystemName(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return `C${String((h % 900) + 100).padStart(3, "0")}`;
}

export function CbtLogoBar({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "shrink-0 flex items-center justify-center bg-white px-3 py-1 border-b border-slate-200",
        className,
      )}
    >
      <img
        src={bannerImage}
        alt="Karthikeyan Analysis"
        className="block h-11 sm:h-14 w-auto max-w-full object-contain"
      />
    </div>
  );
}

export function CbtFooter({ children }: { children?: ReactNode }) {
  return (
    <div className="shrink-0 bg-[#63798c] py-0.5 text-center text-[11px] font-medium text-white">
      {children ?? "Version : 17.07.00"}
    </div>
  );
}

export function CandidatePhoto({
  photoURL,
  name,
  className,
}: {
  photoURL?: string | null;
  name: string;
  className?: string;
}) {
  const fallback = (
    <span className="text-lg font-bold text-slate-500 select-none">
      {initialsFromName(name)}
    </span>
  );
  return (
    <div
      className={cn(
        "flex items-center justify-center overflow-hidden rounded-sm border border-slate-300 bg-slate-50",
        className,
      )}
      title="Candidate photo"
    >
      {photoURL ? (
        <StudentPhotoImage
          photoURL={photoURL}
          imgClassName="h-full w-full object-contain object-center"
          fallback={fallback}
        />
      ) : (
        fallback
      )}
    </div>
  );
}

/** Right-hand strip with photo and name, used on the instruction screens. */
export function CandidateSidebar({
  photoURL,
  name,
}: {
  photoURL?: string | null;
  name: string;
}) {
  return (
    <aside className="hidden md:flex w-[210px] shrink-0 flex-col items-center gap-2 border-l border-slate-300 bg-white p-4">
      <CandidatePhoto photoURL={photoURL} name={name} className="h-24 w-24" />
      <div className="text-center text-sm font-bold text-sky-700 break-words">
        {name}
      </div>
    </aside>
  );
}

/**
 * Question-palette marker. Shapes follow the CBT convention:
 * answered = green (rounded top), not answered = red (rounded bottom),
 * not visited = grey square, marked = purple circle, answered & marked =
 * purple circle with a green tick.
 */
export function PaletteShape({
  status,
  label,
  current,
  onClick,
  size = "md",
  title,
  required,
}: {
  status: CbtPaletteStatus;
  label: ReactNode;
  current?: boolean;
  onClick?: () => void;
  size?: "sm" | "md";
  title?: string;
  /** Red * badge: the question has to be attempted. */
  required?: boolean;
}) {
  // Answered points up, not answered points down (drawn on a layer of its own,
  // so the badges are not clipped away with it).
  const shape =
    status === "answered"
      ? "bg-[#4caf50] [clip-path:polygon(50%_0,100%_30%,100%_100%,0_100%,0_30%)]"
      : status === "not_answered"
        ? "bg-[#d9421a] [clip-path:polygon(0_0,100%_0,100%_70%,50%_100%,0_70%)]"
        : status === "marked_for_review" || status === "answered_marked"
          ? "bg-[#6a3fb5] rounded-full"
          : "bg-gradient-to-b from-white to-[#e2e2e2] border border-slate-400 rounded-[4px]";
  const text = status === "not_visited" ? "text-slate-800" : "text-white";
  const dims = size === "sm" ? "h-7 w-7 text-[11px]" : "h-9 w-9 text-sm";
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      title={title}
      onClick={onClick}
      className={cn(
        "relative inline-flex items-center justify-center font-semibold tabular-nums",
        dims,
        text,
        onClick && "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500",
        current && "scale-110 drop-shadow-md",
      )}
    >
      <span aria-hidden className={cn("absolute inset-0", shape)} />
      <span className="relative">{label}</span>
      {required ? (
        <span
          aria-hidden
          className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#e53525] text-[12px] leading-none text-white"
        >
          <span className="translate-y-[2px]">*</span>
        </span>
      ) : null}
      {status === "answered_marked" ? (
        <span
          className="absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#4caf50] ring-1 ring-white"
          aria-label="Answered and marked for review"
        >
          <Check className="h-2.5 w-2.5 text-white" strokeWidth={4} />
        </span>
      ) : null}
    </Tag>
  );
}

const KEY_ROWS = ["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm"];

/** Sign-in field with an icon and an on-screen keyboard button, as on exam-hall systems. */
export function CbtSignInField({
  icon: Icon,
  label,
  value,
  onChange,
  type = "text",
  readOnly,
  autoFocus,
  placeholder,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  onChange?: (value: string) => void;
  type?: "text" | "password";
  readOnly?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(false);
  const key = "h-8 min-w-7 rounded border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-800 hover:bg-sky-50";
  return (
    <div>
      <div className="flex overflow-hidden rounded border border-slate-300 bg-white focus-within:border-sky-500">
        <span className="flex w-11 shrink-0 items-center justify-center border-r border-slate-300 bg-slate-100 text-slate-600">
          <Icon className="h-5 w-5" />
        </span>
        <input
          aria-label={label}
          type={type}
          value={value}
          readOnly={readOnly}
          autoFocus={autoFocus}
          placeholder={placeholder}
          autoComplete="off"
          onChange={(e) => onChange?.(e.target.value)}
          className={cn("h-10 min-w-0 flex-1 px-3 text-sm outline-none", readOnly && "text-slate-500")}
        />
        <button
          type="button"
          aria-label={`On-screen keyboard for ${label}`}
          aria-expanded={open}
          disabled={readOnly}
          onClick={() => setOpen((v) => !v)}
          className="flex w-11 shrink-0 items-center justify-center border-l border-slate-300 bg-slate-100 text-slate-600 disabled:opacity-50"
        >
          <Keyboard className="h-5 w-5" />
        </button>
      </div>
      {open && !readOnly ? (
        <div className="mt-1 space-y-1 rounded border border-slate-300 bg-slate-200 p-1.5">
          {KEY_ROWS.map((row) => (
            <div key={row} className="flex justify-center gap-1">
              {[...row].map((ch) => {
                const out = shift ? ch.toUpperCase() : ch;
                return (
                  <button key={ch} type="button" className={key} onClick={() => onChange?.(value + out)}>
                    {out}
                  </button>
                );
              })}
            </div>
          ))}
          <div className="flex justify-center gap-1">
            <button type="button" className={cn(key, shift && "bg-sky-200")} onClick={() => setShift((v) => !v)}>
              Shift
            </button>
            <button type="button" className={key} onClick={() => onChange?.("")}>
              Clear
            </button>
            <button type="button" aria-label="Backspace" className={key} onClick={() => onChange?.(value.slice(0, -1))}>
              <Delete className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

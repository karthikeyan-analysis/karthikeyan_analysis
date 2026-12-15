import type { ReactNode } from "react";
import { Check } from "lucide-react";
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
        "shrink-0 flex items-center bg-white px-3 py-1.5 border-b border-slate-200",
        className,
      )}
    >
      <img
        src={bannerImage}
        alt="Karthikeyan Analysis"
        className="block h-10 w-auto max-w-[220px] sm:max-w-[300px] object-contain object-left"
      />
    </div>
  );
}

export function CbtFooter({ children }: { children?: ReactNode }) {
  return (
    <div className="shrink-0 bg-slate-600 py-0.5 text-center text-[10px] font-medium text-white">
      {children ?? "Karthikeyan Analysis · CBT Portal"}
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
}: {
  status: CbtPaletteStatus;
  label: ReactNode;
  current?: boolean;
  onClick?: () => void;
  size?: "sm" | "md";
  title?: string;
}) {
  const shape =
    status === "answered"
      ? "bg-[#4caf50] text-white border-[#3d8b40] rounded-t-[999px] rounded-b-[6px]"
      : status === "not_answered"
        ? "bg-[#e8501f] text-white border-[#b93c14] rounded-b-[999px] rounded-t-[6px]"
        : status === "marked_for_review" || status === "answered_marked"
          ? "bg-[#6a3fb5] text-white border-[#51308c] rounded-full"
          : "bg-slate-100 text-slate-800 border-slate-300 rounded-[6px]";
  const dims = size === "sm" ? "h-7 w-7 text-[11px]" : "h-9 w-9 text-sm";
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      title={title}
      onClick={onClick}
      className={cn(
        "relative inline-flex items-center justify-center border font-semibold tabular-nums",
        dims,
        shape,
        onClick &&
          "transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500",
        current && "ring-2 ring-sky-600 ring-offset-1",
      )}
    >
      {label}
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

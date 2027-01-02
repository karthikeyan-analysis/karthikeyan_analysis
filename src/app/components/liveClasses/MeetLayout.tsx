import type { ReactNode } from "react";
import { X } from "lucide-react";

/** Meet-style frame shared by the teacher's room and the student's room. */
export function MeetRoom({
  notices,
  stage,
  tiles,
  tileCount,
  panel,
  panelOpen,
  onClosePanel,
  info,
  controls,
}: {
  notices?: ReactNode;
  /** The big video. */
  stage: ReactNode;
  /** Small videos beside the stage (below it on phones). Give each `meetTileClass`. */
  tiles: ReactNode;
  tileCount: number;
  /** Comments and doubts. Stays mounted while closed so a typed draft is kept. */
  panel: ReactNode;
  panelOpen: boolean;
  onClosePanel: () => void;
  info: ReactNode;
  controls: ReactNode;
}) {
  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#202124] text-slate-100">
      <div className="shrink-0 space-y-2 px-3 pt-3">{notices}</div>

      <div className="relative flex min-h-0 flex-1 flex-col gap-3 px-3 pt-1 lg:flex-row">
        <main className="min-h-0 min-w-0 flex-1">{stage}</main>

        {tileCount > 0 && (
          <div
            className={`flex shrink-0 gap-2 overflow-x-auto lg:min-h-0 lg:overflow-x-hidden lg:overflow-y-auto ${
              tileCount > 3
                ? "lg:grid lg:w-[26rem] lg:grid-cols-2 lg:content-start"
                : "lg:w-64 lg:flex-col"
            }`}
          >
            {tiles}
          </div>
        )}

        <aside
          className={`${
            panelOpen ? "flex" : "hidden"
          } absolute inset-x-2 inset-y-1 z-30 flex-col gap-3 overflow-y-auto rounded-2xl bg-[#202124] p-1 lg:static lg:w-80 lg:shrink-0 lg:p-0`}
        >
          <button
            type="button"
            onClick={onClosePanel}
            aria-label="Close comments and doubts"
            className="sticky top-0 z-10 ml-auto shrink-0 rounded-full bg-[#3c4043] p-2 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
          {panel}
        </aside>
      </div>

      <footer className="shrink-0 px-3 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-3">
        <div className="mb-2 min-w-0 text-center lg:mb-0 lg:text-left">{info}</div>
        <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-3">{controls}</div>
      </footer>
    </div>
  );
}

export const meetTileClass = "aspect-video w-40 shrink-0 self-start bg-[#3c4043] lg:w-full";

/** Round control-bar button. `off` is the red "switched off" look. */
export function MeetButton({
  label,
  onClick,
  disabled,
  off,
  active,
  badge,
  wide,
  danger,
  children,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  off?: boolean;
  active?: boolean;
  badge?: number;
  /** The long pill used for hanging up. */
  wide?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  const colour =
    off || danger
      ? "bg-[#ea4335] text-white hover:bg-[#d93025]"
      : active
        ? "bg-[#a8c7fa] text-[#062e6f] hover:bg-[#93b8f8]"
        : "bg-[#3c4043] text-white hover:bg-[#4a4e51]";
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`relative flex h-11 shrink-0 items-center justify-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-60 sm:h-12 ${
        wide ? "w-16 sm:w-[4.5rem]" : "w-11 sm:w-12"
      } ${colour}`}
    >
      {children}
      {badge ? (
        <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1 text-[11px] font-bold text-slate-900">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

/** Class name, people count and connection state, at the left of the bar. */
export function MeetInfo({
  title,
  detail,
  connected,
  onReconnect,
}: {
  title: string;
  detail: string;
  connected: boolean;
  onReconnect: () => void;
}) {
  return (
    <>
      <p className="truncate text-sm font-semibold">{title}</p>
      <p className="text-xs text-slate-300">
        {detail} ·{" "}
        {connected ? (
          <span className="text-emerald-400">Connected</span>
        ) : (
          <button type="button" onClick={onReconnect} className="font-bold text-amber-300 underline">
            Reconnecting · Rejoin
          </button>
        )}
      </p>
    </>
  );
}

/** Side panel starts open on a laptop and closed on a phone. */
export const panelStartsOpen = () => window.matchMedia("(min-width: 1024px)").matches;

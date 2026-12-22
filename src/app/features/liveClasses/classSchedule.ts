import type { LiveClass } from "./types";

/**
 * The student "Join Class" button stays locked until the scheduled start time,
 * unless the host has already opened the room. Pure.
 */
export function isJoinLocked(
  cls: Pick<LiveClass, "status" | "scheduledAt">,
  nowMs: number,
): boolean {
  if (cls.status !== "scheduled" || !cls.scheduledAt) return false;
  const start = new Date(cls.scheduledAt).getTime();
  return Number.isFinite(start) && nowMs < start;
}

export function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }).toUpperCase();
}

/** "25 Dec 2026 · 05:00 PM – 07:00 PM" (end optional). */
export function formatClassWindow(startIso: string, endIso?: string): string {
  const s = new Date(startIso);
  if (Number.isNaN(s.getTime())) return "";
  const date = s.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  return endIso && !Number.isNaN(new Date(endIso).getTime())
    ? `${date} · ${formatClock(startIso)} – ${formatClock(endIso)}`
    : `${date} · ${formatClock(startIso)}`;
}

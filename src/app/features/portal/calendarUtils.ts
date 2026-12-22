/** Pure helpers for the month-view schedule calendar (Sunday-first, like the design). */

export interface CalendarCell {
  date: Date;
  key: string;
  inMonth: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Local-date key, "2026-12-25". */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Weeks (Sun..Sat) covering the month; leading/trailing days are flagged `inMonth: false`. */
export function monthGrid(year: number, month: number): CalendarCell[][] {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - first.getDay());
  const weeks: CalendarCell[][] = [];
  const cursor = new Date(start);
  do {
    const week: CalendarCell[] = [];
    for (let i = 0; i < 7; i++) {
      week.push({
        date: new Date(cursor),
        key: dayKey(cursor),
        inMonth: cursor.getMonth() === month,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  } while (cursor.getMonth() === month || cursor.getDay() !== 0);
  return weeks;
}

export function groupByDay<T>(
  items: T[],
  getDate: (item: T) => Date | null,
): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const item of items) {
    const d = getDate(item);
    if (!d || Number.isNaN(d.getTime())) continue;
    (out[dayKey(d)] ||= []).push(item);
  }
  return out;
}

export function addMonths(year: number, month: number, delta: number) {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

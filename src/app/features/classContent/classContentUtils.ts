/**
 * Subject-wise Class Notes and Class Recordings ("Class – 01, Measures of
 * Central Tendency, 14 Dec 2026"). Pure, so portal and app agree.
 */
export interface ClassItemInput {
  id: string;
  title: string;
  subject?: string;
  topic?: string;
  classNo?: number;
  classDate?: string;
  uploadDate?: string;
}

export interface NumberedClassItem<T> {
  item: T;
  classNo: number;
  topic: string;
  date: string;
}

export const itemDate = (i: ClassItemInput) => i.classDate || i.uploadDate || "";

export const subjectOf = (i: ClassItemInput) => i.subject?.trim() || "General";

/**
 * Orders one subject's items oldest-first and gives each a class number. An
 * explicit classNo wins; older uploads without one are numbered by date into
 * the unused numbers.
 */
export function numberClasses<T extends ClassItemInput>(items: T[]): NumberedClassItem<T>[] {
  const sorted = [...items].sort((a, b) => itemDate(a).localeCompare(itemDate(b)) || a.title.localeCompare(b.title));
  const taken = new Set(sorted.map((i) => i.classNo).filter((n): n is number => !!n && n > 0));
  let next = 1;
  const out = sorted.map((item) => {
    let classNo = item.classNo && item.classNo > 0 ? item.classNo : 0;
    if (!classNo) {
      while (taken.has(next)) next++;
      classNo = next;
      taken.add(next);
    }
    return { item, classNo, topic: item.topic?.trim() || item.title, date: itemDate(item) };
  });
  return out.sort((a, b) => a.classNo - b.classNo || a.date.localeCompare(b.date));
}

export interface SubjectGroup<T> {
  subject: string;
  total: number;
  items: T[];
}

/** Subjects in the batch's configured order first, then any others alphabetically. */
export function groupBySubject<T extends ClassItemInput>(items: T[], preferred: string[] = []): SubjectGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const i of items) {
    const key = subjectOf(i);
    map.set(key, [...(map.get(key) || []), i]);
  }
  const rank = (s: string) => {
    const at = preferred.indexOf(s);
    return at === -1 ? preferred.length : at;
  };
  return [...map.entries()]
    .map(([subject, list]) => ({ subject, total: list.length, items: list }))
    .sort((a, b) => rank(a.subject) - rank(b.subject) || a.subject.localeCompare(b.subject));
}

export type ClassTab = "all" | "recent" | "pending";

export const RECENT_DAYS = 7;

/** "Recent" = dated within the last 7 days. "Pending" = not opened by this student yet. */
export function filterClasses<T extends ClassItemInput>(
  rows: NumberedClassItem<T>[],
  tab: ClassTab,
  search: string,
  seenIds: Set<string>,
  nowMs: number,
): NumberedClassItem<T>[] {
  const needle = search.trim().toLowerCase();
  const cutoff = nowMs - RECENT_DAYS * 86_400_000;
  return rows.filter((r) => {
    if (tab === "recent" && !(Date.parse(r.date) >= cutoff)) return false;
    if (tab === "pending" && seenIds.has(r.item.id)) return false;
    if (!needle) return true;
    return (
      r.topic.toLowerCase().includes(needle) ||
      r.item.title.toLowerCase().includes(needle) ||
      `class - ${String(r.classNo).padStart(2, "0")}`.includes(needle) ||
      `class ${r.classNo}`.includes(needle)
    );
  });
}

export const classLabel = (n: number) => `Class – ${String(n).padStart(2, "0")}`;

/** 7518 → "2:05:18" */
export function formatRecordingLength(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${Number(mm)}:${ss}`;
}

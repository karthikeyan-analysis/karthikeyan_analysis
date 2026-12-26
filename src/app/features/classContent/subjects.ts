/** The subjects in the client's designs, plus whatever the batches themselves list. */
export const CORE_SUBJECTS = ["Statistics", "Economics", "Mathematics"];

export function subjectOptions(batches: { id: string; subjects?: string[] }[], batchIds?: string[]): string[] {
  const set = new Set(CORE_SUBJECTS);
  for (const b of batches) {
    if (batchIds?.length && !batchIds.includes(b.id)) continue;
    for (const s of b.subjects || []) if (s.trim()) set.add(s.trim());
  }
  return [...set];
}

/**
 * Reciprocal Rank Fusion: merges ranked lists without needing comparable
 * scores. A chunk ranked well by either vector or keyword search rises to the
 * top; one ranked well by both rises further. k=60 is the usual constant.
 */
export function rrfFuse<T extends { id: string }>(lists: T[][], k = 60): Array<T & { score: number }> {
  const scores = new Map<string, { item: T; score: number }>();
  for (const list of lists) {
    list.forEach((item, rank) => {
      const entry = scores.get(item.id) ?? { item, score: 0 };
      entry.score += 1 / (k + rank + 1);
      scores.set(item.id, entry);
    });
  }
  return [...scores.values()]
    .sort((a, b) => b.score - a.score)
    .map(({ item, score }) => ({ ...item, score }));
}

/**
 * Keeps the best results but caps how many come from any single document,
 * so a question asked across the library is answered from the library rather
 * than from whichever long document matches most often.
 */
export function capPerDocument<T extends { documentId: string }>(items: T[], perDoc: number, limit: number): T[] {
  const counts = new Map<string, number>();
  const out: T[] = [];
  for (const item of items) {
    const n = counts.get(item.documentId) ?? 0;
    if (n >= perDoc) continue;
    counts.set(item.documentId, n + 1);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

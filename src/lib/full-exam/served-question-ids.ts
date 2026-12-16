/**
 * The items a live exam has already picked, in serve order.
 * Stored on the session so a reload shows the same items.
 * Every id must already be in the prefetched pool.
 */

export function isLiveAdaptiveAnalysis(analysis: unknown): boolean {
  if (!analysis || typeof analysis !== "object") return false;
  const config = (analysis as { sessionConfig?: { liveAdaptive?: unknown } }).sessionConfig;
  return config?.liveAdaptive === true;
}

export function readServedQuestionIds(analysis: unknown): string[] {
  if (!analysis || typeof analysis !== "object") return [];
  const raw = (analysis as { servedQuestionIds?: unknown }).servedQuestionIds;
  if (!Array.isArray(raw)) return [];
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    if (typeof value !== "string") continue;
    const id = value.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * Accept a served list only when every id was already prefetched for this sitting.
 * Anything outside that pool is rejected.
 */
export function servedIdsWithinPool(
  ids: readonly unknown[],
  pool: readonly string[]
): string[] | null {
  const allowed = new Set(pool.map((id) => id.trim()).filter(Boolean));
  if (allowed.size === 0) return null;
  const accepted: string[] = [];
  const seen = new Set<string>();
  for (const value of ids) {
    if (typeof value !== "string") return null;
    const id = value.trim();
    if (!id || seen.has(id)) continue;
    if (!allowed.has(id)) return null;
    seen.add(id);
    accepted.push(id);
  }
  return accepted;
}

export function analysisWithServedQuestionIds(
  analysis: unknown,
  ids: readonly string[]
): Record<string, unknown> {
  const base =
    analysis && typeof analysis === "object" && !Array.isArray(analysis)
      ? { ...(analysis as Record<string, unknown>) }
      : {};
  return { ...base, servedQuestionIds: [...ids] };
}

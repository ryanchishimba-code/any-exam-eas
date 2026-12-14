import { TRIAL_ACCESS_FRACTION } from "@/lib/billing-config";

/** ceil(count × TRIAL_ACCESS_FRACTION), clamped to the list. Empty and invalid sizes are 0. */
export function trialSliceCount(total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const count = Math.ceil(total * TRIAL_ACCESS_FRACTION);
  if (!Number.isFinite(count) || count <= 0) return 0;
  return Math.min(total, count);
}

/**
 * First ceil(fraction) ids, in the order given.
 * When pinnedId sits past that prefix, it replaces the last unlocked slot.
 * The result is stable: no dates, no user state, no shuffle.
 */
export function trialUnlockedIds(idsInOrder: readonly string[], pinnedId?: string | null): string[] {
  const count = trialSliceCount(idsInOrder.length);
  if (count === 0) return [];
  const chosen = idsInOrder.slice(0, count);
  if (!pinnedId) return chosen;
  const pinnedIndex = idsInOrder.indexOf(pinnedId);
  if (pinnedIndex < 0 || pinnedIndex < count) return chosen;
  const replaced = chosen.slice();
  replaced[replaced.length - 1] = pinnedId;
  return replaced;
}

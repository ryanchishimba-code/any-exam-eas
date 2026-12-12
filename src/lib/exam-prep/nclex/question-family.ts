/**
 * Near-duplicate families, shared by any board that stores them.
 *
 * `curation_meta.family` is a string id shared by questions that are the same
 * scenario with light edits. A missing, blank, or non-string value does not
 * group the row with anything else. Nursing still treats that row as its own
 * family, keyed by its id. A board whose rows have no stored family is left
 * on the picker path it already had.
 */

/**
 * Boards that load answered family labels before the bank sample.
 * Nursing is the original. Pharmacy is the first other board whose rows
 * carry `curation_meta.family`. Any other board still gets the in-session
 * rule when a sampled row has the key; it does not pay for the history read
 * unless that happens.
 */
export function fieldLoadsQuestionFamilyHistory(fieldId: string): boolean {
  return fieldId === "nursing" || fieldId === "pharmacy";
}

export const QUESTION_FAMILY_META_KEY = "family";

export function readStoredQuestionFamily(curationMeta: unknown): string | null {
  if (!curationMeta || typeof curationMeta !== "object" || Array.isArray(curationMeta)) {
    return null;
  }
  const value = (curationMeta as Record<string, unknown>)[QUESTION_FAMILY_META_KEY];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function poolHasStoredQuestionFamily(
  items: readonly { curationMeta?: unknown }[]
): boolean {
  for (const item of items) {
    if (readStoredQuestionFamily(item.curationMeta)) return true;
  }
  return false;
}

/** Family id used for selection. Null stored family falls back to the question id. */
export function questionFamilyKey(item: {
  id?: string | null;
  curationMeta?: unknown;
}): string | null {
  const stored = readStoredQuestionFamily(item.curationMeta);
  if (stored) return stored;
  const id = item.id?.trim() ?? "";
  return id.length > 0 ? id : null;
}

/**
 * One question per family until every family in `pool` is already in
 * `seenFamilies` or in the pick. After that, later questions from a family
 * already represented may fill the remaining slots up to `limit`.
 *
 * `headroom` keeps extra unseen families so a later quality pass can drop a
 * few without reaching for a family the student has already seen. Repeats are
 * not added just to fill that headroom.
 *
 * Input order is kept, so the caller shuffles when the session should vary.
 */
export function takeQuestionsByFamily<T extends { id?: string | null; curationMeta?: unknown }>(
  pool: readonly T[],
  limit: number,
  seenFamilies: ReadonlySet<string>,
  headroom?: number
): T[] {
  const sessionLimit = Math.max(0, Math.floor(limit));
  const cap = Math.max(sessionLimit, Math.floor(headroom ?? sessionLimit));
  if (sessionLimit === 0 || pool.length === 0) return [];

  const fresh: T[] = [];
  const repeats: T[] = [];
  const seenInFresh = new Set<string>();
  const usedIds = new Set<string>();

  for (const item of pool) {
    const id = item.id?.trim() ?? "";
    if (id && usedIds.has(id)) continue;
    const family = questionFamilyKey(item);
    if (!family) continue;
    if (id) usedIds.add(id);
    if (seenFamilies.has(family) || seenInFresh.has(family)) {
      repeats.push(item);
      continue;
    }
    seenInFresh.add(family);
    fresh.push(item);
  }

  if (fresh.length >= sessionLimit) return fresh.slice(0, Math.min(fresh.length, cap));

  const covered = new Set<string>(seenFamilies);
  for (const family of seenInFresh) covered.add(family);
  let exhausted = true;
  const seenPoolIds = new Set<string>();
  for (const item of pool) {
    const id = item.id?.trim() ?? "";
    if (id && seenPoolIds.has(id)) continue;
    if (id) seenPoolIds.add(id);
    const family = questionFamilyKey(item);
    if (!family || covered.has(family)) continue;
    exhausted = false;
    break;
  }
  if (!exhausted) return fresh;

  const out = [...fresh];
  for (const item of repeats) {
    if (out.length >= sessionLimit) break;
    out.push(item);
  }
  return out;
}

type PickerFamilyHistory = {
  /** Nursing selection keys: family labels plus the id of an untagged answered row. */
  keys: ReadonlySet<string>;
  /** Explicit `curation_meta.family` labels. Other boards use only these. */
  familyLabels: readonly string[];
};

/**
 * One question from each stored family until the pool is covered.
 * Nursing always runs, including id-keyed rows with no stored family.
 * Any other board runs only when a row has `curation_meta.family`, and then
 * history is the family label, so an untagged row is not dropped for having
 * been answered. A pool with no stored family is returned as-is.
 */
export function selectPickerQuestionsByFamily<
  T extends { id?: string | null; curationMeta?: unknown },
>(params: {
  fieldId: string;
  items: readonly T[];
  limit: number;
  seen?: PickerFamilyHistory | null;
}): T[] {
  const nursing = params.fieldId === "nursing";
  if (!nursing && !poolHasStoredQuestionFamily(params.items)) {
    return params.items as T[];
  }
  const seenKeys = nursing
    ? new Set(params.seen?.keys ?? [])
    : new Set(params.seen?.familyLabels ?? []);
  const picked = takeQuestionsByFamily(
    params.items,
    params.limit,
    seenKeys,
    params.items.length
  );
  return picked.length > 0 ? picked : (params.items as T[]);
}

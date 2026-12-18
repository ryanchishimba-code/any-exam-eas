/**
 * Verified-first ranking for study sessions and full-exam pickers.
 * A row is verified when a person locked it (`manualCorrection`) or it carries
 * a guideline citation. Unseen order, topic filters, and difficulty stay in
 * front of this preference.
 */

export type VerifiedItemSource = {
  id?: string;
  manualCorrection?: boolean | null;
  generationMeta?: Record<string, unknown> | null;
  references?: unknown;
  citations?: unknown;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function referenceLooksVerified(entry: unknown): boolean {
  if (typeof entry === "string") return entry.trim().length > 0;
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
  const row = entry as { label?: unknown; citation?: unknown; url?: unknown; title?: unknown };
  return Boolean(text(row.citation) || text(row.url) || text(row.label) || text(row.title));
}

/** Guideline-referenced when the bank stored at least one usable citation. */
export function hasVerifiedReferences(source: VerifiedItemSource): boolean {
  const refs = source.references;
  if (Array.isArray(refs) && refs.some(referenceLooksVerified)) return true;
  const citations = source.citations;
  if (Array.isArray(citations) && citations.some(referenceLooksVerified)) return true;
  return false;
}

export function isVerifiedBankItem(source: VerifiedItemSource): boolean {
  if (source.manualCorrection === true) return true;
  const meta = source.generationMeta;
  if (meta && meta.manualCorrection === true) return true;
  return hasVerifiedReferences(source);
}

function seenRank(id: string | undefined, seenIds: ReadonlySet<string> | undefined): number {
  if (!seenIds || seenIds.size === 0) return 0;
  return id && seenIds.has(id) ? 1 : 0;
}

/**
 * Unseen before seen, then verified before unverified.
 * Equal ranks keep their incoming order.
 */
export function compareVerifiedUnseen(
  left: VerifiedItemSource,
  right: VerifiedItemSource,
  seenIds?: ReadonlySet<string>
): number {
  const seenDelta = seenRank(left.id?.trim(), seenIds) - seenRank(right.id?.trim(), seenIds);
  if (seenDelta !== 0) return seenDelta;
  return Number(isVerifiedBankItem(right)) - Number(isVerifiedBankItem(left));
}

/** Stable verified-first order. Does not drop or duplicate rows. */
export function preferVerifiedBankItems<T extends VerifiedItemSource>(
  items: readonly T[],
  seenIds?: ReadonlySet<string>
): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      const delta = compareVerifiedUnseen(left.item, right.item, seenIds);
      return delta !== 0 ? delta : left.index - right.index;
    })
    .map((row) => row.item);
}

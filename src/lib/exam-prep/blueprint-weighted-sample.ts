/**
 * Board-agnostic blueprint-weighted sitting assembly.
 * Quotas come from each field's published blueprint. A short domain backfills
 * from the remaining eligible pool. Existing eligibility filters stay with
 * the caller — this only reorders and swaps rows already allowed to serve.
 */

import { aanpFnpItemDomain } from "@/lib/exam-prep/aanp-fnp/domain-mix";
import { examClientNeedsCategory } from "@/lib/exam-prep/nclex-client-needs-quota";
import { classifyNaplexSittingItem } from "@/lib/exam-prep/sitting-blueprint";
import { panceItemContentId } from "@/lib/exam-prep/pance/sitting";
import { preferVerifiedBankItems } from "@/lib/exam-prep/verified-item";
import { getExamBlueprint } from "@/lib/engine/blueprints";
import { blueprintCategoryIdForQuestion } from "@/lib/inventory/blueprint-domain-pool";
import type { BankItem } from "@/lib/question-bank";

export type BlueprintQuota = {
  id: string;
  weight: number;
  target: number;
};

export function blueprintWeightsForField(fieldId: string): Record<string, number> {
  const blueprint = getExamBlueprint(fieldId);
  if (!blueprint) return {};
  const weights: Record<string, number> = {};
  for (const category of blueprint.categories) {
    if (category.weight > 0) weights[category.id] = category.weight;
  }
  return weights;
}

/** Largest-remainder quotas that sum to `limit`. */
export function allocateBlueprintQuotas(
  limit: number,
  weights: Readonly<Record<string, number>>
): BlueprintQuota[] {
  const length = Math.max(0, Math.floor(limit) || 0);
  const entries = Object.entries(weights).filter(([, weight]) => weight > 0);
  if (length === 0 || entries.length === 0) return [];
  const totalWeight = entries.reduce((sum, [, weight]) => sum + weight, 0);
  const rows = entries.map(([id, weight]) => {
    const exact = (weight / totalWeight) * length;
    return { id, weight, exact, target: Math.floor(exact) };
  });
  let assigned = rows.reduce((sum, row) => sum + row.target, 0);
  const byRemainder = [...rows].sort(
    (left, right) => right.exact - right.target - (left.exact - left.target) || left.id.localeCompare(right.id)
  );
  for (const row of byRemainder) {
    if (assigned >= length) break;
    row.target += 1;
    assigned += 1;
  }
  return rows.map(({ id, weight, target }) => ({ id, weight, target }));
}

function textField(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Blueprint domain for one eligible row. Null when the row is unclassified. */
export function blueprintDomainIdForItem(fieldId: string, item: BankItem): string | null {
  const field = fieldId.trim().toLowerCase();
  if (field === "nursing" || field === "nclex") {
    return examClientNeedsCategory(item);
  }
  if (field === "pharmacy" || field === "naplex") {
    const slot = classifyNaplexSittingItem(item);
    return slot.areaId === "unclassified" ? null : slot.areaId;
  }
  if (field === "aanp-fnp") return aanpFnpItemDomain(item);
  if (field === "pance") return panceItemContentId(item);

  const weights = blueprintWeightsForField(field);
  const explicit = textField(item.blueprintDomain) || textField(item.topicCategory);
  if (explicit && weights[explicit] != null) return explicit;
  return blueprintCategoryIdForQuestion(field, {
    subjectId: textField(item.subjectId) || undefined,
    clientNeeds: textField(item.clientNeedsCategory) || explicit || null,
  });
}

function itemKey(item: BankItem): string {
  return item.id?.trim() || item.question;
}

/**
 * Rebalance a sitting toward blueprint quotas.
 * A domain that cannot fill its quota keeps what the pool has; leftover slots
 * backfill from other eligible rows. The result never exceeds `limit` and
 * never repeats an id.
 */
export function balanceSittingToBlueprintWeights(params: {
  seated: readonly BankItem[];
  pool: readonly BankItem[];
  limit: number;
  fieldId: string;
  seenIds?: ReadonlySet<string>;
}): BankItem[] {
  const limit = Math.max(0, Math.floor(params.limit) || 0);
  if (limit === 0) return [];
  const weights = blueprintWeightsForField(params.fieldId);
  const quotas = allocateBlueprintQuotas(limit, weights);
  if (quotas.length === 0) return params.seated.slice(0, limit);

  const quotaById = new Map(quotas.map((row) => [row.id, row.target]));
  const preferred = preferVerifiedBankItems(params.seated, params.seenIds).slice(0, limit);
  const pool = preferVerifiedBankItems(params.pool, params.seenIds);
  const used = new Set(preferred.map(itemKey));
  const out = [...preferred];

  const counts = (): Map<string, number> => {
    const next = new Map<string, number>();
    for (const item of out) {
      const domain = blueprintDomainIdForItem(params.fieldId, item) ?? "unclassified";
      next.set(domain, (next.get(domain) ?? 0) + 1);
    }
    return next;
  };

  for (let guard = 0; guard < limit * 4; guard += 1) {
    const have = counts();
    const under = quotas.find((row) => (have.get(row.id) ?? 0) < row.target);
    if (!under) break;
    const overId =
      quotas.find((row) => (have.get(row.id) ?? 0) > row.target)?.id ??
      ((have.get("unclassified") ?? 0) > 0 ? "unclassified" : null);
    if (!overId) break;
    const dropIndex = out.findIndex(
      (item) => (blueprintDomainIdForItem(params.fieldId, item) ?? "unclassified") === overId
    );
    if (dropIndex < 0) break;
    const replacement = pool.find((item) => {
      const key = itemKey(item);
      if (used.has(key)) return false;
      return blueprintDomainIdForItem(params.fieldId, item) === under.id;
    });
    if (!replacement) {
      // This domain is short. Leave the over-quota row and try the next deficit
      // on a later pass by treating the short domain as filled.
      quotaById.set(under.id, have.get(under.id) ?? 0);
      quotas.find((row) => row.id === under.id)!.target = have.get(under.id) ?? 0;
      continue;
    }
    const dropped = out[dropIndex]!;
    used.delete(itemKey(dropped));
    used.add(itemKey(replacement));
    out[dropIndex] = replacement;
  }

  if (out.length >= limit) return out.slice(0, limit);

  for (const item of pool) {
    if (out.length >= limit) break;
    const key = itemKey(item);
    if (used.has(key)) continue;
    used.add(key);
    out.push(item);
  }
  return out.slice(0, limit);
}

/**
 * Sample `limit` rows toward blueprint weights.
 * Unseen verified rows fill first. A short domain backfills without duplicates.
 */
export function sampleByBlueprintWeights(params: {
  items: readonly BankItem[];
  limit: number;
  fieldId: string;
  seenIds?: ReadonlySet<string>;
}): BankItem[] {
  const limit = Math.max(0, Math.floor(params.limit) || 0);
  if (limit === 0 || params.items.length === 0) return [];
  const ordered = preferVerifiedBankItems(params.items, params.seenIds);
  const weights = blueprintWeightsForField(params.fieldId);
  const quotas = allocateBlueprintQuotas(limit, weights);
  if (quotas.length === 0) return ordered.slice(0, limit);

  const buckets = new Map<string, BankItem[]>();
  const unclassified: BankItem[] = [];
  const used = new Set<string>();
  for (const item of ordered) {
    const key = itemKey(item);
    if (used.has(key)) continue;
    used.add(key);
    const domain = blueprintDomainIdForItem(params.fieldId, item);
    if (!domain || weights[domain] == null) {
      unclassified.push(item);
      continue;
    }
    const list = buckets.get(domain) ?? [];
    list.push(item);
    buckets.set(domain, list);
  }

  const picked: BankItem[] = [];
  const taken = new Set<string>();
  const take = (item: BankItem | undefined) => {
    if (!item) return false;
    const key = itemKey(item);
    if (taken.has(key)) return false;
    taken.add(key);
    picked.push(item);
    return true;
  };

  for (const quota of quotas) {
    const bucket = buckets.get(quota.id) ?? [];
    let filled = 0;
    for (const item of bucket) {
      if (filled >= quota.target || picked.length >= limit) break;
      if (take(item)) filled += 1;
    }
  }

  const leftovers = [
    ...quotas.flatMap((quota) => buckets.get(quota.id) ?? []),
    ...unclassified,
  ];
  for (const item of leftovers) {
    if (picked.length >= limit) break;
    take(item);
  }
  return picked.slice(0, limit);
}

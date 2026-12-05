import type { BankItem } from "@/lib/question-bank";
import {
  isNclexDelegationStem,
  maxDelegationServeCount
} from "@/lib/exam-prep/nclex/delegation-balance";
import { finalizeExamSessionItems } from "@/lib/exam-prep/finalize-exam-selection";
import {
  dedupeItemsByClinicalCase
} from "@/lib/exam-prep/diverse-session-selection";
import { questionFamilyKey } from "@/lib/exam-prep/nclex/question-family";

export { dedupeItemsByClinicalCase as dedupeNclexItemsByClinicalCase };

function delegationAllowed(candidate: BankItem, selected: readonly BankItem[], limit: number): boolean {
  if (!isNclexDelegationStem(candidate.question, candidate.vignette ?? candidate.scenario)) {
    return true;
  }
  const delegationCount = selected.filter((row) =>
    isNclexDelegationStem(row.question, row.vignette ?? row.scenario)
  ).length;
  return delegationCount < maxDelegationServeCount(limit);
}

/**
 * A second question from a family waits until every family in the pool is
 * already answered or already in this session. Delegation-blocked leftovers
 * do not hold the rest of the session back.
 */
function familyAllowed(
  candidate: BankItem,
  selected: readonly BankItem[],
  pool: readonly BankItem[],
  seenFamilies: ReadonlySet<string>,
  limit: number
): boolean {
  const family = questionFamilyKey(candidate);
  if (!family) return true;
  const used = new Set<string>(seenFamilies);
  for (const row of selected) {
    const key = questionFamilyKey(row);
    if (key) used.add(key);
  }
  if (!used.has(family)) return true;

  for (const item of pool) {
    const key = questionFamilyKey(item);
    if (!key || used.has(key)) continue;
    if (delegationAllowed(item, selected, limit)) return false;
  }
  return true;
}

/** NCLEX session selection — diverse spread, family coverage, delegation/UAP cap. */
export function selectNclexSessionBankItems(
  items: BankItem[],
  limit: number,
  seed?: number,
  seenFamilies?: ReadonlySet<string>
): BankItem[] {
  const seen = seenFamilies ?? new Set<string>();
  return finalizeExamSessionItems(items, limit, {
    seed,
    requestedCount: limit,
    acceptCandidate: (candidate, selected) => {
      if (!delegationAllowed(candidate, selected, limit)) return false;
      return familyAllowed(candidate, selected, items, seen, limit);
    },
  });
}

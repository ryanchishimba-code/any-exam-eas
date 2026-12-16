/**
 * NCLEX full-exam shape for the live picker.
 * Three whole cases, one in each third of the first 85 items.
 * Bow-tie and trend standalones enter at item 86, about one in ten.
 */

import {
  CJ_STANDALONE_CHANCE,
  NCLEX_CASE_LENGTH,
  NCLEX_MINIMUM_ITEMS,
  nclexMinimumThirds,
} from "@/lib/full-exam/nclex-exam-shape";
import type { AdaptiveCandidate, AdaptiveShapeContext } from "@/lib/full-exam/adaptive-pick";

function caseOpener<T extends AdaptiveCandidate>(available: readonly T[]): T | null {
  const openers = available.filter((item) => item.role === "case" && item.stepIndex === 1 && item.setId);
  for (const opener of openers) {
    const complete = Array.from({ length: NCLEX_CASE_LENGTH }, (_, index) => index + 1).every(
      (step) =>
        step === 1 || available.some((item) => item.setId === opener.setId && item.stepIndex === step)
    );
    if (complete) return opener;
  }
  return null;
}

/** Reserved NCLEX slot, or null when the ability picker should fill a knowledge item. */
export function pickNclexShapeItem<T extends AdaptiveCandidate>(
  context: AdaptiveShapeContext<T>
): T | null {
  const last = context.delivered[context.delivered.length - 1];
  if (last?.role === "case" && last.setId) {
    const next = context.available.find(
      (item) => item.setId === last.setId && item.stepIndex === (last.stepIndex ?? 0) + 1
    );
    if (next) return next;
  }

  const deliveredCount = context.delivered.length;
  if (deliveredCount < NCLEX_MINIMUM_ITEMS) {
    const thirds = nclexMinimumThirds(NCLEX_MINIMUM_ITEMS);
    const thirdIndex = thirds.findIndex(
      (third) => deliveredCount >= third.start && deliveredCount < third.end
    );
    const casesStarted = context.delivered.filter(
      (item) => item.role === "case" && item.stepIndex === 1
    ).length;
    const room = NCLEX_MINIMUM_ITEMS - deliveredCount;
    if (thirdIndex >= 0 && casesStarted <= thirdIndex && room >= NCLEX_CASE_LENGTH) {
      return caseOpener(context.available);
    }
    return null;
  }

  if (context.random() < CJ_STANDALONE_CHANCE) {
    const standalones = context.available.filter(
      (item) =>
        (item.role === "bow_tie" || item.role === "trend") &&
        (item.stepIndex == null || item.stepIndex <= 1)
    );
    if (standalones.length === 0) return null;
    return standalones[Math.floor(context.random() * standalones.length)] ?? null;
  }
  return null;
}

/** Cases, bow-ties, and trends are released only by the shape hook. */
export function nclexAbilityReserved(item: AdaptiveCandidate): boolean {
  return item.role === "case" || item.role === "bow_tie" || item.role === "trend";
}

/** Study-item view of the same case, bow-tie, and trend split. */
export function nclexRoleFromStudy(item: {
  type?: string;
  ngnFormat?: string;
  setId?: string;
  stepIndex?: number;
  ngnPayload?: { kind?: string; setId?: string; stepIndex?: number; clinicalItemType?: string };
}): "case" | "knowledge" | "bow_tie" | "trend" {
  const setId = item.setId ?? item.ngnPayload?.setId;
  const step = item.stepIndex ?? item.ngnPayload?.stepIndex;
  if (setId && typeof step === "number") return "case";
  const kind = `${item.type ?? ""} ${item.ngnFormat ?? ""} ${item.ngnPayload?.kind ?? ""} ${item.ngnPayload?.clinicalItemType ?? ""}`.toLowerCase();
  if (kind.includes("bow")) return "bow_tie";
  if (kind.includes("trend")) return "trend";
  return "knowledge";
}

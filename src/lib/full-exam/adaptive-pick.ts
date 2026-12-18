/**
 * Next item for a live full exam.
 * The profile supplies weights, a calculation share, and an optional shape hook.
 */

import { pickCatNext, type CatSelectableItem } from "@/lib/questions/cat-select";
import type { CatSessionState } from "@/lib/questions/cat-engine";

export type AdaptiveRole = "case" | "knowledge" | "bow_tie" | "trend";

export type AdaptiveCandidate = CatSelectableItem & {
  active?: boolean;
  qaPassed?: boolean;
  /** Explicitly withheld by the serve gate, including a code-hidden id. */
  codeHidden?: boolean;
  blueprintKey?: string | null;
  calculation?: boolean;
  role?: AdaptiveRole | null;
  logit?: number | null;
  /** Hand-corrected or guideline-referenced. Preferred after blueprint filters. */
  verified?: boolean;
};

export type AdaptiveShapeContext<T extends AdaptiveCandidate> = {
  delivered: readonly T[];
  available: readonly T[];
  random: () => number;
};

/** Active, QA-passed, and not code-hidden. Missing flags were already filtered upstream. */
export function adaptiveItemServable(item: Pick<AdaptiveCandidate, "active" | "qaPassed" | "codeHidden">): boolean {
  if (item.active === false) return false;
  if (item.qaPassed === false) return false;
  if (item.codeHidden === true) return false;
  return true;
}

export function sequentialCaseOpen<T extends Pick<AdaptiveCandidate, "setId" | "stepIndex">>(
  item: T | null | undefined,
  pool: readonly T[]
): boolean {
  if (!item?.setId) return false;
  const nextStep = (item.stepIndex ?? 0) + 1;
  return pool.some((candidate) => candidate.setId === item.setId && candidate.stepIndex === nextStep);
}

function preferBlueprint<T extends AdaptiveCandidate>(
  candidates: readonly T[],
  delivered: readonly T[],
  weights: Readonly<Record<string, number>>,
  plannedLength: number
): T[] {
  const keys = Object.keys(weights).filter((key) => weights[key]! > 0);
  if (keys.length === 0 || plannedLength <= 0) return [...candidates];
  const counts = new Map<string, number>();
  for (const item of delivered) {
    const key = item.blueprintKey;
    if (!key || weights[key] == null) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const deficit = (key: string) => weights[key]! * plannedLength - (counts.get(key) ?? 0);
  let best = Number.NEGATIVE_INFINITY;
  for (const item of candidates) {
    if (!item.blueprintKey || weights[item.blueprintKey] == null) continue;
    best = Math.max(best, deficit(item.blueprintKey));
  }
  if (!Number.isFinite(best)) return [...candidates];
  const favored = candidates.filter(
    (item) => item.blueprintKey && weights[item.blueprintKey] != null && deficit(item.blueprintKey) >= best - 1e-9
  );
  return favored.length > 0 ? [...favored] : [...candidates];
}

function preferCalculation<T extends AdaptiveCandidate>(
  candidates: readonly T[],
  delivered: readonly T[],
  share: number,
  plannedLength: number
): T[] {
  if (share <= 0 || plannedLength <= 0 || delivered.length === 0) return [...candidates];
  const seen = delivered.filter((item) => item.calculation).length / delivered.length;
  if (seen >= share) return [...candidates];
  const calculations = candidates.filter((item) => item.calculation);
  return calculations.length > 0 ? calculations : [...candidates];
}

/**
 * One pick. Shape hook first, then blueprint and calculation, then ability band.
 * Ineligible rows are dropped before either step.
 */
export function pickAdaptiveNext<T extends AdaptiveCandidate>(input: {
  state: CatSessionState;
  pool: readonly T[];
  used: ReadonlySet<string>;
  delivered: readonly T[];
  random?: () => number;
  weights?: Readonly<Record<string, number>>;
  calculationShare?: number;
  plannedLength: number;
  shape?: ((context: AdaptiveShapeContext<T>) => T | null) | null;
  reserved?: (item: T, deliveredCount: number) => boolean;
}): T | null {
  const random = input.random ?? Math.random;
  const available = input.pool.filter((item) => !input.used.has(item.id) && adaptiveItemServable(item));
  if (available.length === 0) return null;

  const shaped = input.shape?.({ delivered: input.delivered, available, random }) ?? null;
  if (shaped && !input.used.has(shaped.id) && adaptiveItemServable(shaped)) return shaped;

  const reserved = input.reserved ?? (() => false);
  const open = available.filter((item) => !reserved(item, input.delivered.length));
  const starters = open.filter((item) => item.stepIndex == null || item.stepIndex <= 1);
  let candidates = starters.length > 0 ? starters : open;
  candidates = preferBlueprint(candidates, input.delivered, input.weights ?? {}, input.plannedLength);
  candidates = preferCalculation(
    candidates,
    input.delivered,
    input.calculationShare ?? 0,
    input.plannedLength
  );
  const verified = candidates.filter((item) => item.verified === true);
  if (verified.length > 0) candidates = verified;
  if (candidates.length === 0) return null;
  return pickCatNext(input.state, candidates, input.used, random, { delivered: input.delivered });
}

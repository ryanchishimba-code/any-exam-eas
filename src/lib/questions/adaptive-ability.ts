/**
 * Practice-line ability for one sitting.
 * A standard-normal prior keeps a short run near the line.
 * Item logits are on the same scale. No board name belongs in this file.
 */

export type AbilityBand = "easy" | "medium" | "hard";

export const PRACTICE_LINE = 0;
/** 95 percent interval. */
export const ADAPTIVE_CI_Z = 1.96;

/** Band stand-in until a calibrated logit is stored on the item. */
export const BAND_LOGIT: Record<AbilityBand, number> = {
  easy: -1,
  medium: 0,
  hard: 1,
};

export const PRACTICE_LINE_HEADLINE = {
  above: "Above the practice line",
  below: "Below the practice line",
  too_close: "Too close to call",
} as const;

export const PRACTICE_LINE_SMALL_PRINT =
  "This is a practice exam, not a board result.";

export type PracticeLineCall = keyof typeof PRACTICE_LINE_HEADLINE;

export type ScoredResponse = {
  correct: boolean;
  band: AbilityBand;
  /** Calibrated item logit. The band stand-in is used when this is absent. */
  logit?: number | null;
};

export type AdaptiveStopReason = "confidence" | "maximum" | "time";

export function itemLogit(response: ScoredResponse): number {
  if (typeof response.logit === "number" && Number.isFinite(response.logit)) return response.logit;
  return BAND_LOGIT[response.band];
}

function sigmoid(value: number): number {
  if (value >= 20) return 1;
  if (value <= -20) return 0;
  const raised = Math.exp(value);
  return raised / (1 + raised);
}

/** Posterior mode and standard error. Prior precision is 1. */
export function estimateAbility(responses: readonly ScoredResponse[]): { theta: number; se: number } {
  if (responses.length === 0) return { theta: 0, se: 1 };
  let theta = 0;
  for (let iteration = 0; iteration < 24; iteration += 1) {
    let gradient = -theta;
    let info = 1;
    for (const response of responses) {
      const probability = sigmoid(theta - itemLogit(response));
      gradient += (response.correct ? 1 : 0) - probability;
      info += probability * (1 - probability);
    }
    const step = Math.max(-1, Math.min(1, gradient / Math.max(info, 1e-6)));
    theta += step;
    if (Math.abs(step) < 1e-7) break;
  }
  let info = 1;
  for (const response of responses) {
    const probability = sigmoid(theta - itemLogit(response));
    info += probability * (1 - probability);
  }
  return { theta, se: 1 / Math.sqrt(Math.max(info, 1e-6)) };
}

export function abilityInterval(theta: number, se: number): { low: number; high: number } {
  const margin = ADAPTIVE_CI_Z * (Number.isFinite(se) && se > 0 ? se : 1);
  const center = Number.isFinite(theta) ? theta : 0;
  return { low: center - margin, high: center + margin };
}

export function practiceLineCall(theta: number, se: number): PracticeLineCall {
  const interval = abilityInterval(theta, se);
  if (interval.low > PRACTICE_LINE) return "above";
  if (interval.high < PRACTICE_LINE) return "below";
  return "too_close";
}

/**
 * Stop after the minimum once the interval clears the line.
 * At the maximum, stop either way. An open case waits.
 * Time running out uses the same call on the items already answered.
 */
export function adaptiveStopDecision(input: {
  answered: number;
  minItems: number;
  maxItems: number;
  theta: number;
  se: number;
  caseOpen: boolean;
  timeUp: boolean;
}): { stop: boolean; reason?: AdaptiveStopReason; call: PracticeLineCall } {
  const call = practiceLineCall(input.theta, input.se);
  if (input.caseOpen) return { stop: false, call };
  if (input.timeUp) return { stop: true, reason: "time", call };
  const answered = Math.max(0, Math.floor(input.answered));
  if (answered >= input.maxItems) return { stop: true, reason: "maximum", call };
  if (answered >= input.minItems && call !== "too_close") {
    return { stop: true, reason: "confidence", call };
  }
  return { stop: false, call };
}

export function practiceLineSentence(input: {
  call: PracticeLineCall;
  answered: number;
  stopReason?: AdaptiveStopReason | "minimum" | null;
}): string {
  const count = Math.max(0, Math.floor(input.answered));
  if (input.stopReason === "time") return `Time ran out after ${count} items.`;
  if (input.call === "too_close") {
    return `Reached ${count} items. The interval still covers the practice line.`;
  }
  return `Stopped after ${count} items. The pattern was stable.`;
}

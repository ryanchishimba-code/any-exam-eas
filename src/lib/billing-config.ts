/** Billing/trial constants — edge-safe (no Stripe SDK). */

import { PRO_MONTHLY_PRICE_USD } from "@/lib/pricing-defaults";

/** App-native free trial (days) — starts at signup without a payment method. */
export const TRIAL_DAYS = Number(process.env.TRIAL_DAYS ?? "5");

/**
 * Trial size in every student-facing sentence. Confirmed at 100 questions.
 * Do not read the env here: a deployment override was printing 500 on /nclex.
 */
export const TRIAL_LIFETIME_QUESTIONS = 100;

/**
 * Questions the study API will actually serve on a trial.
 * `TRIAL_LIFETIME_QUESTIONS` in the environment can raise this on a deployment.
 * Public copy stays on {@link TRIAL_LIFETIME_QUESTIONS}.
 */
export const TRIAL_ENFORCED_QUESTION_CAP = readTrialQuestionCap(
  process.env.TRIAL_LIFETIME_QUESTIONS
);

export function readTrialQuestionCap(raw: string | undefined): number {
  if (raw == null || raw.trim() === "") return TRIAL_LIFETIME_QUESTIONS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return TRIAL_LIFETIME_QUESTIONS;
  return Math.floor(parsed);
}

/**
 * Share of each board's live Quick Bites and flashcard feed a live free trial may open.
 * The slice is ceil(count × this fraction), in that board's display order.
 * Paid plans receive the full library. Signed-out visitors and expired trials do not.
 * This does not change the question-bank cap.
 */
export const TRIAL_ACCESS_FRACTION = 0.3;

/** Flashcard feeds use the shared trial fraction. */
export const TRIAL_FLASHCARD_FEED_FRACTION = TRIAL_ACCESS_FRACTION;

/**
 * Lifetime question cap after trial expires.
 * Post-trial users keep login + dashboard only — study surfaces are locked.
 */
export const FREE_TIER_LIFETIME_QUESTIONS = Number(
  process.env.FREE_TIER_LIFETIME_QUESTIONS ?? "0"
);

/** Optional paid intro (legacy). Omit STRIPE_TRIAL_INTRO_PRICE_ID for standard $0 trial. */
export const TRIAL_INTRO_PRICE_USD = Number(process.env.TRIAL_INTRO_PRICE_USD ?? "17.99");

/** @deprecated Use TIER_MONTHLY_USD from subscription-tiers — kept for API compat (Pro monthly). */
export const MONTHLY_PRICE_USD = PRO_MONTHLY_PRICE_USD;

/** Percent savings vs paying monthly for the same period. */
export const BILLING_INTERVAL_SAVINGS = {
  monthly: 0,
  quarterly: 5,
  semiannual: 12,
  yearly: 30,
} as const;

export type BillingInterval = keyof typeof BILLING_INTERVAL_SAVINGS;

export const INTERVAL_MONTHS: Record<BillingInterval, number> = {
  monthly: 1,
  quarterly: 3,
  semiannual: 6,
  yearly: 12,
};

/** Human-readable duration labels. */
export const INTERVAL_DISPLAY_LABELS: Record<BillingInterval, string> = {
  monthly: "Monthly",
  quarterly: "3 Months",
  semiannual: "6 Months",
  yearly: "12 Months",
};

/** @deprecated Use intervalTotalUsd(tier, "yearly") from billing-plans. */
export const YEARLY_PRICE_USD = Number(process.env.PRO_YEARLY_PRICE_USD ?? process.env.YEARLY_PRICE_USD ?? "235.12");

export const GRACE_PERIOD_DAYS = Number(process.env.GRACE_PERIOD_DAYS ?? "3");

export function gracePeriodEnd(from = new Date()): Date {
  const end = new Date(from);
  end.setDate(end.getDate() + GRACE_PERIOD_DAYS);
  return end;
}

/** End of app-native free trial (used at signup before Stripe subscription exists). */
export function trialEndsAtFromNow(from = new Date()): Date {
  const end = new Date(from);
  end.setDate(end.getDate() + TRIAL_DAYS);
  return end;
}

/** Legacy $17.99 intro checkout — disabled unless both env vars are set. */
export function usesIntroTrialPricing(): boolean {
  return (
    process.env.ENABLE_LEGACY_INTRO_TRIAL === "true" &&
    Boolean(process.env.STRIPE_TRIAL_INTRO_PRICE_ID?.trim())
  );
}

/** Rough MRR for staff dashboards (active × tier monthly; trialing users excluded until first charge). */
export function estimateMrr(activeSubscribers: number, activeTrials: number): number {
  void activeTrials;
  return Math.round(activeSubscribers * MONTHLY_PRICE_USD * 100) / 100;
}

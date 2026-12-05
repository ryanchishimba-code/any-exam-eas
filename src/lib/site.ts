import {
  TRIAL_DAYS,
  TRIAL_INTRO_PRICE_USD,
  TRIAL_LIFETIME_QUESTIONS,
  usesIntroTrialPricing,
} from "@/lib/billing-config";
import {
  BILLING_GUARANTEE_HEADLINE,
  BILLING_POLICY_SHORT,
  BILLING_TRIAL_DISCLOSURE,
  formatPlanUsd,
  getBillingPlanTier,
  intervalRenewalLabel,
  intervalSavingsUsd,
  type BillingPlanTier,
} from "@/lib/billing-plans";
import type { BillingInterval } from "@/lib/billing-config";
import {
  startingMonthlyUsd,
  TIER_MONTHLY_USD,
  type SubscriptionTier,
} from "@/lib/subscription-tiers";
import { parseSubscriptionTier } from "@/lib/subscription-tiers";
import { PRICING_TRIAL_OFFER_LINE } from "@/lib/marketing/legal-copy";

export const SITE_NAME = "AnyExamEasy";
export const SITE_DOMAIN = "anyexameasy.com";

/** Short disclaimer for signup and marketing surfaces. */
export const MARKETING_DISCLAIMER =
  "AnyExamEasy is a study support tool. We do not guarantee exam results, licensure, or employment outcomes.";

/** User-facing label for in-app progress scores (not exam readiness claims). */
export const PRACTICE_PROGRESS_LABEL = "Practice progress";

export const PRACTICE_PROGRESS_HINT =
  "In-app practice metric only — not a predictor of board exam results.";

export const PROGRESS_METRICS_DISCLAIMER =
  "Practice scores and progress metrics reflect activity on this platform only. They do not predict licensure exam performance.";

export {
  TRIAL_DAYS,
  TRIAL_INTRO_PRICE_USD,
  usesIntroTrialPricing,
  BILLING_GUARANTEE_HEADLINE,
  BILLING_POLICY_SHORT,
  BILLING_TRIAL_DISCLOSURE,
};

export function formatMonthlyPrice(tier: SubscriptionTier = "pro"): string {
  return formatPlanUsd(TIER_MONTHLY_USD[tier]);
}

export function formatStartingPrice(): string {
  return formatPlanUsd(startingMonthlyUsd());
}

/** Amount charged at checkout to start a trial ($0 unless legacy intro pricing is enabled). */
export function formatTrialTodayPrice(): string {
  if (usesIntroTrialPricing()) return formatTrialIntroPrice();
  return "$0";
}

export function formatTrialIntroPrice(): string {
  if (!usesIntroTrialPricing()) return "$0";
  return `$${TRIAL_INTRO_PRICE_USD.toFixed(2)}`;
}

export function formatTrialEntryPrice(): string {
  return formatTrialTodayPrice();
}

export function formatTrialLabel(): string {
  return `${TRIAL_DAYS}-day free trial`;
}

/**
 * Approved trial offer for /pricing and trial checkout.
 * Product line: 5-day free trial, no payment method required, then Pro monthly.
 */
export function formatPricingCheckoutTrialOffer(): string {
  return PRICING_TRIAL_OFFER_LINE;
}

/** Subhead under “Try for free” on /checkout?plan=trial. */
export function formatCheckoutTrialPageDescription(
  interval: BillingInterval = "monthly"
): string {
  const base = `${formatTrialLabel()} · ${formatTrialTodayPrice()} today · no payment method required`;
  if (interval !== "monthly") return base;
  return `${base} · then ${formatMonthlyPrice("pro")}/mo`;
}

/** e.g. "100 practice questions during your 5-day trial" */
export function formatTrialQuestionLimit(): string {
  return `${TRIAL_LIFETIME_QUESTIONS} practice questions during your ${TRIAL_DAYS}-day trial`;
}

/** Home and board landing hero bands — one short, accurate trial line. */
export function formatLandingHeroTrialLine(): string {
  return `${TRIAL_DAYS}-day trial · ${TRIAL_LIFETIME_QUESTIONS} practice questions · no payment method`;
}

/** Trial scope — same facts as {@link formatLandingHeroTrialLine}. */
export function formatLandingTrialScopeSentence(): string {
  return `The ${TRIAL_DAYS}-day trial includes ${TRIAL_LIFETIME_QUESTIONS} practice questions across all six boards with no payment method`;
}

/** Board landing FAQ — same trial facts as the hero line. */
export function formatLandingTrialFaqAnswer(): string {
  return `Start a ${TRIAL_DAYS}-day trial with ${TRIAL_LIFETIME_QUESTIONS} practice questions across seven exams, including MPJE. No payment method required; cancel in Settings anytime.`;
}

/**
 * Signup trial scope. The liability pass uses this same sentence.
 * Count is the confirmed 100-question trial, not an environment override.
 */
export function formatSignupTrialScope(): string {
  return `Your trial includes ${TRIAL_LIFETIME_QUESTIONS} practice questions across all six boards, plus Roadmap and Deep Dives.`;
}

/**
 * One line for signup. Counts come from the trial config: the question cap,
 * one full-length adaptive exam, and the first 10% of a 200-card feed
 * (NCLEX, NAPLEX, PANCE, and AANP FNP). USMLE and NPTE-PT have no flashcard feed.
 */
export function formatTrialLimitsLine(): string {
  const flashcards = Math.ceil(200 * 0.1);
  return `${TRIAL_DAYS}-day free trial, no card: ${TRIAL_LIFETIME_QUESTIONS} questions, one full-length exam, and the first ${flashcards} of 200 flashcards on the NCLEX, NAPLEX, PANCE, and AANP FNP feeds.`;
}

/** Public trial sentence. 100 is the confirmed cap, not the env override. */
export function formatPublicTrialOfferLine(): string {
  return `100 questions, 5 days, no card. Then ${formatMonthlyPrice("pro")}/month, cancel anytime.`;
}

/** Signup line when the visitor has not chosen a board yet. */
export function formatSignupAllBoardsOfferLine(): string {
  return `For NCLEX, NAPLEX, USMLE, PANCE, FNP, and NPTE-PT. ${formatPublicTrialOfferLine()}`;
}

/** NCLEX signup and hero. One price, no other-board flashcard list. */
export function formatNclexSignupOfferLine(): string {
  return `5-day free trial, no card. 100 questions, then ${formatMonthlyPrice("pro")}/month. Cancel anytime.`;
}

export function formatNclexHeroOfferLine(): string {
  return formatPublicTrialOfferLine();
}

/** After-trial price. Use on pricing, FAQ, and checkout only. */
export function formatAfterTrialPriceLine(): string {
  return `${formatMonthlyPrice("pro")}/month, all six boards, cancel anytime`;
}

/** Primary marketing CTA label (buttons, sticky bars, nav). */
export const TRIAL_CTA_LABEL = "Start free trial, no card required";

export function formatTrialCtaLabel(): string {
  return TRIAL_CTA_LABEL;
}

export function formatTrialCtaWithSavings(
  tier: SubscriptionTier = "pro",
  interval: BillingInterval = "monthly"
): string {
  void tier;
  void interval;
  return formatTrialCtaLabel();
}

export function formatTrialCtaSubline(
  tier: SubscriptionTier = "pro",
  interval: BillingInterval = "monthly"
): string {
  const plan = getBillingPlanTier(tier, interval);
  const afterTrial = formatTierAfterTrialLine(tier, interval).replace(/^After trial: /, "");
  if (plan.savingsPercent === 0) {
    return `Then ${afterTrial} · ${BILLING_TRIAL_DISCLOSURE}`;
  }
  const savings = intervalSavingsUsd(tier, interval);
  return `Then ${afterTrial} · save ${formatPlanUsd(savings)} vs monthly · ${BILLING_TRIAL_DISCLOSURE}`;
}

export function formatCheckoutContinueCta(
  plan: "trial" | "subscribe",
  tier: SubscriptionTier,
  interval: BillingInterval
): string {
  void plan;
  void tier;
  void interval;
  return "Continue to Payment";
}

export function formatTrialHeroOffer(): string {
  return `${formatTrialCtaLabel()} · plans from ${formatStartingPrice()}/mo · ${BILLING_TRIAL_DISCLOSURE}`;
}

export const TRIAL_PAYMENT_DISCLOSURE = `${TRIAL_DAYS}-day free trial · ${BILLING_TRIAL_DISCLOSURE} · cancel before trial ends and you won't be charged · ${BILLING_POLICY_SHORT}`;

export function formatLandingConversionSubtitle(): string {
  return `${formatTrialLabel()} · ${BILLING_TRIAL_DISCLOSURE}`;
}

export function formatLandingStickyDetail(): string {
  return formatPricingCheckoutTrialOffer();
}

/** Primary headline for no-payment trial callouts. */
export const NO_PAYMENT_TRIAL_HEADLINE = "No payment method required";

/** Supporting copy under the headline on prominent callouts. */
export const NO_PAYMENT_TRIAL_SUBLINE = `Try for free with email — no payment method required, and no checkout until you choose to upgrade. Your ${TRIAL_DAYS}-day trial includes ${TRIAL_LIFETIME_QUESTIONS} practice questions instantly.`;

/** Short badge label for CTAs and sticky bars. */
export const NO_PAYMENT_TRIAL_BADGE = "No payment method required";

export const SIGNUP_PAYMENT_REQUIRED_NOTE =
  `No payment required to start. Your ${TRIAL_DAYS}-day trial includes ${TRIAL_LIFETIME_QUESTIONS} practice questions instantly.`;

export function formatTrialPlanDetail(): string {
  return `${formatTrialLabel()} · ${TRIAL_LIFETIME_QUESTIONS} questions · no payment method required · upgrade anytime for unlimited access`;
}

export function formatTrialCheckoutDescription(): string {
  return `${formatPricingCheckoutTrialOffer()}. Upgrade when you want unlimited access.`;
}

export const TRIAL_CARD_DISCLOSURE = TRIAL_PAYMENT_DISCLOSURE;

export function formatPricingHeadline(): string {
  if (usesIntroTrialPricing()) {
    return `${formatTrialIntroPrice()} / ${TRIAL_DAYS}-day trial → Pro from ${formatStartingPrice()}/mo`;
  }
  return `${TRIAL_DAYS}-day free trial · Pro at ${formatMonthlyPrice("pro")}/mo · no payment required`;
}

export function formatTierPriceLine(plan: BillingPlanTier): string {
  if (plan.interval === "monthly") {
    return `${formatPlanUsd(plan.totalUsd)}/month`;
  }
  return `${formatPlanUsd(plan.totalUsd)} billed every ${plan.months} months`;
}

export function formatTierAfterTrialLine(
  tier: SubscriptionTier,
  interval: BillingInterval
): string {
  return `After trial: ${intervalRenewalLabel(tier, interval)}`;
}

export function formatTierName(_tier: SubscriptionTier = "pro"): string {
  return "Pro";
}

export { parseSubscriptionTier };

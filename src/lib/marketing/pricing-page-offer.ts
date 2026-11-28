import { TRIAL_DAYS } from "@/lib/billing-config";
import { LANDING_TRIAL_HREF } from "@/lib/landing/trial-href";

/**
 * Annual Offer in /pricing JSON-LD.
 *
 * Off because the page math is $235.12 and the only active yearly Stripe price
 * is $279.97. The pricing page stays monthly-only either way. Set this to true
 * to publish the annual Offer again. Does not change Stripe prices or env vars.
 */
export const PRICING_ANNUAL_OFFER_ENABLED = false;

/**
 * Card-free monthly Pro trial. Every public /pricing CTA uses this href,
 * including the sticky header Free trial button. Never `interval=year`.
 */
export const PRICING_MONTHLY_TRIAL_HREF = LANDING_TRIAL_HREF;

/** One trial line under the pricing CTA. "5-day" appears once. */
export const PRICING_FOLD_TRIAL_LINE = `${TRIAL_DAYS}-day free trial · no card required · cancel anytime`;

export const PRICING_TRUST_LINE =
  "Clinician-reviewed by RNs, PTs and MDs · sources on every explanation";

/**
 * Unlinked on purpose. The review page names a PharmD and an RN, says not
 * every item is individually clinician-reviewed, and shows a source only when
 * the question has one. Do not point this sentence at /about or
 * /how-questions-are-reviewed until that page supports it.
 */
export const PRICING_TRUST_HREF: "/about" | "/how-questions-are-reviewed" | null = null;

/** Short "what's included" sitting directly under the pricing CTA. */
export const PRICING_INCLUDED_NEAR_CTA = [
  {
    title: "Roadmap",
    body: "A personalized study plan mapped to the official blueprint for your exam.",
  },
  {
    title: "Deep Dive",
    body: "Structured review modules you open from missed questions.",
  },
  {
    title: "Full Exam",
    body: "Timed, full-length practice exams with board-day pacing.",
  },
] as const;

import type { BillingInterval } from "@/lib/billing-config";
import { parseBillingInterval } from "@/lib/billing-plans";
import { parseBoardSlug } from "@/lib/auth/board-intent";
import { firstPracticeSetHref } from "@/lib/study/first-ten-href";
import { parseSubscriptionTier, type SubscriptionTier } from "@/lib/subscription-tiers";
import type { SignupPlan } from "@/lib/validators/auth";
import type { ExamSlug } from "@/types/edtech";

export type SignupIntent = {
  /** Invalid or missing `plan` stays on the free trial. */
  plan: SignupPlan;
  /** Invalid or missing `interval` stays monthly. */
  interval: BillingInterval;
  /** Every tier value resolves to Pro. */
  tier: SubscriptionTier;
  exam: ExamSlug | "";
  promo: string;
  /** Single-use pass from `?code=`. Empty when the visitor did not bring one. */
  passCode: string;
};

export function resolveSignupIntent(input: {
  plan?: string | null;
  interval?: string | null;
  tier?: string | null;
  exam?: string | null;
  board?: string | null;
  promo?: string | null;
  code?: string | null;
}): SignupIntent {
  const exam = parseBoardSlug(input.board) ?? parseBoardSlug(input.exam) ?? "";
  return {
    plan: input.plan === "subscribe" ? "subscribe" : "trial",
    interval: parseBillingInterval(input.interval ?? undefined),
    tier: parseSubscriptionTier(input.tier ?? undefined),
    exam,
    promo: input.promo?.trim() ?? "",
    passCode: input.code?.trim().toUpperCase() ?? "",
  };
}

export type SignedInSignupDecision =
  | { action: "checkout"; href: string }
  | { action: "start-trial"; href: string }
  | { action: "dashboard"; href: string };

/**
 * Signed-in trial visits never open Checkout. An explicit subscribe visit
 * still does. A trial that can still be started is started by the page, then
 * the learner lands on the dashboard. Everyone else on a trial link goes to
 * the dashboard too — including a trial that was already used.
 */
export function resolveSignedInSignup(input: {
  plan?: string | null;
  interval?: string | null;
  tier?: string | null;
  promo?: string | null;
  exam?: string | null;
  accessStatus?: string | null;
  trialAvailable: boolean;
}): SignedInSignupDecision {
  if (input.plan?.trim() === "subscribe") {
    return {
      action: "checkout",
      href: signupSubscribeCheckoutPath(resolveSignupIntent(input)),
    };
  }

  const status = input.accessStatus ?? "";
  if (status === "active" || status === "trialing" || !input.trialAvailable) {
    return { action: "dashboard", href: "/dashboard" };
  }

  const exam = parseBoardSlug(input.exam);
  return {
    action: "start-trial",
    href: exam ? signupTrialDestination(exam) : "/dashboard?welcome=trial",
  };
}

/**
 * A signed-in subscribe visit reaches paid checkout. Every other visit,
 * including a trial link and a bare /signup, goes to the dashboard.
 */
export function signedInSignupRedirect(input: {
  plan?: string | null;
  interval?: string | null;
  tier?: string | null;
  promo?: string | null;
  exam?: string | null;
}): string {
  return resolveSignedInSignup({ ...input, trialAvailable: false }).href;
}

/** Paid path after account creation, or the OAuth return for Skip-trial. */
export function signupSubscribeCheckoutPath(
  intent: Pick<SignupIntent, "interval" | "tier" | "promo">
): string {
  const promo = intent.promo ? `&promo=${encodeURIComponent(intent.promo)}` : "";
  return `/checkout?plan=subscribe&interval=${intent.interval}&tier=${intent.tier}${promo}`;
}

/** Boards that arrive from their own landing page lock the exam on the trial form. */
const LOCKED_SIGNUP_EXAMS = new Set<string>([
  "nclex",
  "naplex",
  "usmle",
  "pance",
  "aanp-fnp",
  "npte-pt",
]);

export function signupExamIsLocked(exam: string): boolean {
  return LOCKED_SIGNUP_EXAMS.has(exam);
}

/**
 * Bare /signup has no exam in the URL, so the picker stays changeable.
 * NCLEX is selected so the form can be submitted without an extra tap.
 */
export function visibleSignupExam(initial: ExamSlug | ""): ExamSlug {
  return initial || "nclex";
}

/**
 * Known exam: open the first 10-question set. No welcome flag, so the overlay
 * and the dashboard tour stay off this path. Unknown exam: choose a board.
 */
export function signupTrialDestination(exam: ExamSlug | ""): string {
  if (!exam) return "/select-exam?welcome=trial";
  return firstPracticeSetHref(exam) ?? "/select-exam?welcome=trial";
}

/** One status for the current step. Step 2 is never announced while step 1 is showing. */
export function signupStepStatus(step: 1 | 2): { count: string; name: string } {
  if (step === 1) return { count: "Step 1 of 2", name: "Create your account" };
  return { count: "Step 2 of 2", name: "Choose your exam" };
}

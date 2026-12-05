import Link from "next/link";
import { TRIAL_LIFETIME_QUESTIONS } from "@/lib/billing-config";
import { trialUpgradeCheckoutHref } from "@/lib/dashboard/upgrade-banner";
import { formatMonthlyPrice } from "@/lib/site";
import { ROUTES } from "@/lib/routes";

/** Honest stop when a trial has used its question allowance. The button opens checkout. */
export function TrialCapScreen() {
  const price = formatMonthlyPrice("pro");
  const checkoutHref = trialUpgradeCheckoutHref(ROUTES.dashboard);

  return (
    <div className="mx-auto w-full max-w-lg space-y-6 py-8">
      <header className="space-y-3 text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)] sm:text-3xl">
          You&apos;ve used your {TRIAL_LIFETIME_QUESTIONS} practice questions.
        </h1>
        <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
          Pro is {price}/month, billed monthly. Cancel anytime in Settings. No card is on file, so
          nothing is charged until you complete checkout.
        </p>
      </header>
      <div className="flex flex-col items-stretch gap-3">
        <Link
          href={checkoutHref}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#0f766e] px-5 text-[15px] font-bold text-white"
        >
          Continue to checkout
        </Link>
        <Link
          href={ROUTES.dashboard}
          className="text-center text-sm font-medium text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
        >
          Not now
        </Link>
      </div>
    </div>
  );
}

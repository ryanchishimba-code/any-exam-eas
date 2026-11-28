import Link from "next/link";
import { PricingViewBeacon } from "@/components/pricing/PricingViewBeacon";
import { formatPlanUsd, getBillingPlanTier } from "@/lib/billing-plans";
import { LANDING_TRIAL_HREF } from "@/lib/landing/trial-href";
import { ROUTES } from "@/lib/routes";
import { TRIAL_DAYS } from "@/lib/site";
import { cn } from "@/lib/utils";

type PricingTiersProps = {
  className?: string;
};

/**
 * Monthly Pro card only. Annual, 6-month, and 3-month plans stay in billing
 * and checkout; they are not offered on this page.
 */
export function PricingTiers({ className }: PricingTiersProps) {
  const monthly = getBillingPlanTier("pro", "monthly");

  return (
    <div className={cn("plan", className)} data-pricing-fold>
      <PricingViewBeacon />
      <div className="price">
        {formatPlanUsd(monthly.totalUsd)}
        <span>/month</span>
      </div>
      <p className="plan-term">
        after your {TRIAL_DAYS}-day free trial
      </p>
      <p className="plan-try">Try it out for free. No commitment.</p>
      <Link className="btn btn-primary btn-lg" href={LANDING_TRIAL_HREF} prefetch={false}>
        Start {TRIAL_DAYS}-day free trial, no card needed
      </Link>
      <p className="plan-note">
        No card needed. Cancel anytime in Settings. Already have an account?{" "}
        <Link href={ROUTES.auth.login} prefetch={false}>
          Log in
        </Link>
      </p>
    </div>
  );
}

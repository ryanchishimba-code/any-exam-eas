import Link from "next/link";
import { PricingPlanCta } from "@/components/pricing/PricingPlanCta";
import { PricingViewBeacon } from "@/components/pricing/PricingViewBeacon";
import { formatPlanUsd, getBillingPlanTier } from "@/lib/billing-plans";
import {
  PRICING_FOLD_TRIAL_LINE,
  PRICING_INCLUDED_NEAR_CTA,
  PRICING_MONTHLY_TRIAL_HREF,
  PRICING_TRUST_HREF,
  PRICING_TRUST_LINE,
} from "@/lib/marketing/pricing-page-offer";
import { ROUTES } from "@/lib/routes";
import { TRIAL_CTA_LABEL } from "@/lib/site";
import { cn } from "@/lib/utils";

type PricingTiersProps = {
  className?: string;
};

/**
 * Monthly Pro card only. Longer billing intervals stay in checkout.
 * PRICING_ANNUAL_OFFER_ENABLED controls the annual JSON-LD Offer, not this card.
 */
export function PricingTiers({ className }: PricingTiersProps) {
  const monthly = getBillingPlanTier("pro", "monthly");
  const trust = PRICING_TRUST_HREF ? (
    <p className="plan-trust">
      <Link href={PRICING_TRUST_HREF} prefetch={false}>
        {PRICING_TRUST_LINE}
      </Link>
    </p>
  ) : (
    <p className="plan-trust">{PRICING_TRUST_LINE}</p>
  );

  return (
    <div className={cn("plan", className)} data-pricing-fold>
      <PricingViewBeacon />
      <div className="price">
        {formatPlanUsd(monthly.totalUsd)}
        <span>/month</span>
      </div>
      {trust}
      <PricingPlanCta
        className="btn btn-primary btn-lg"
        href={PRICING_MONTHLY_TRIAL_HREF}
        label={TRIAL_CTA_LABEL}
      />
      <p className="plan-term">{PRICING_FOLD_TRIAL_LINE}</p>
      <ul className="plan-included">
        {PRICING_INCLUDED_NEAR_CTA.map((item) => (
          <li key={item.title}>
            <strong>{item.title}.</strong> {item.body}
          </li>
        ))}
      </ul>
      <p className="plan-note">
        Already have an account?{" "}
        <Link href={ROUTES.auth.login} prefetch={false}>
          Log in
        </Link>
      </p>
    </div>
  );
}

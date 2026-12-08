import { trialUpgradeCheckoutHref } from "@/lib/dashboard/upgrade-banner";
import { ROUTES } from "@/lib/routes";

export type PricingVisitorCta = {
  href: string;
  label: string;
};

/**
 * Logged-out pricing stays the free-trial link.
 * A signed-in trial goes to checkout. A paid plan opens Settings to manage it.
 */
export function pricingCtaForVisitor(input: {
  authenticated: boolean;
  loading: boolean;
  role: string | null;
  hasPremiumAccess: boolean;
  guestHref: string;
  guestLabel: string;
}): PricingVisitorCta {
  if (!input.authenticated || input.loading) {
    return { href: input.guestHref, label: input.guestLabel };
  }
  if (input.role === "trial") {
    return {
      href: trialUpgradeCheckoutHref("/pricing"),
      label: "Upgrade to Pro",
    };
  }
  if (input.hasPremiumAccess || input.role === "staff") {
    return { href: ROUTES.settings, label: "Manage Pro" };
  }
  return { href: input.guestHref, label: input.guestLabel };
}

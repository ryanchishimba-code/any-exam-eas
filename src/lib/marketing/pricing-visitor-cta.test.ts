import { describe, expect, it } from "vitest";
import { pricingCtaForVisitor } from "@/lib/marketing/pricing-visitor-cta";
import { PRICING_MONTHLY_TRIAL_HREF } from "@/lib/marketing/pricing-page-offer";
import { TRIAL_CTA_LABEL } from "@/lib/site";

const guest = {
  guestHref: PRICING_MONTHLY_TRIAL_HREF,
  guestLabel: TRIAL_CTA_LABEL,
};

describe("pricing CTA by visitor", () => {
  it("keeps the free-trial link for logged-out visitors", () => {
    expect(
      pricingCtaForVisitor({
        ...guest,
        authenticated: false,
        loading: false,
        role: null,
        hasPremiumAccess: false,
      })
    ).toEqual({ href: PRICING_MONTHLY_TRIAL_HREF, label: TRIAL_CTA_LABEL });
  });

  it("sends a signed-in trial to checkout", () => {
    const cta = pricingCtaForVisitor({
      ...guest,
      authenticated: true,
      loading: false,
      role: "trial",
      hasPremiumAccess: true,
    });
    expect(cta.label).toBe("Upgrade to Pro");
    expect(cta.href).toContain("/checkout?");
    expect(cta.href).toContain("plan=subscribe");
    expect(cta.href).not.toContain("/signup");
  });

  it("lets a paid visitor manage the current plan", () => {
    expect(
      pricingCtaForVisitor({
        ...guest,
        authenticated: true,
        loading: false,
        role: "subscriber",
        hasPremiumAccess: true,
      })
    ).toEqual({ href: "/settings", label: "Manage Pro" });
  });

  it("does not swap the label while access is still loading", () => {
    expect(
      pricingCtaForVisitor({
        ...guest,
        authenticated: true,
        loading: true,
        role: "trial",
        hasPremiumAccess: true,
      }).label
    ).toBe(TRIAL_CTA_LABEL);
  });
});

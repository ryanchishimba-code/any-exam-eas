/**
 * Pricing and trial checkout offer copy.
 *
 *   npx vitest run --project component tests/unit/components/PricingCheckoutOffer.test.tsx
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CheckoutOrderSummary } from "@/components/checkout/CheckoutOrderSummary";
import { UpgradeIntervalChoice } from "@/components/checkout/UpgradeIntervalChoice";
import { PricingBelowFold } from "@/components/pricing/PricingBelowFold";
import { PricingTiers } from "@/components/pricing/PricingTiers";
import { PRICING_NONREFUNDABLE_NOTE } from "@/lib/marketing/legal-copy";
import {
  PRICING_FOLD_TRIAL_LINE,
  PRICING_MONTHLY_TRIAL_HREF,
  PRICING_TRUST_LINE,
} from "@/lib/marketing/pricing-page-offer";
import { buildPlanPricing } from "@/lib/promo-pricing";

vi.mock("@/lib/analytics", () => ({
  analytics: {
    pricingViewed: vi.fn(),
    planSelected: vi.fn(),
  },
}));

const APPROVED = "5-day free trial · no payment method required · then $27.99/mo";

describe("pricing and checkout offer copy", () => {
  it("shows only the monthly plan on the pricing card", () => {
    render(<PricingTiers />);

    expect(screen.getByText("$27.99")).toBeInTheDocument();
    expect(screen.getByText("/month")).toBeInTheDocument();
    const trial = screen.getByRole("link", { name: /start free trial, no card required/i });
    expect(trial).toHaveAttribute("href", PRICING_MONTHLY_TRIAL_HREF);
    expect(screen.getAllByRole("link", { name: /start free trial/i })).toHaveLength(1);
    expect(screen.getByText(PRICING_FOLD_TRIAL_LINE)).toBeInTheDocument();
    expect(screen.getByText(PRICING_TRUST_LINE).closest("a")).toBeNull();
    expect(screen.getByText(/Roadmap\./)).toBeInTheDocument();
    expect(screen.getByText(/Deep Dive\./)).toBeInTheDocument();
    expect(screen.getByText(/Full Exam\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^log in$/i })).toHaveAttribute("href", "/login");
    expect(screen.queryByText(/5 days free, then \$27\.99\/month/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/start 5-day free trial/i)).not.toBeInTheDocument();
    expect(screen.queryByText(APPROVED)).not.toBeInTheDocument();
    expect(screen.queryByText(/other billing options/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/save 30%/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\$235\.12/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\$147\.79/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\$79\.77/)).not.toBeInTheDocument();
    expect(screen.queryByText(/non-refundable/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/20% off first month/i)).not.toBeInTheDocument();
    const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href") ?? "");
    expect(hrefs.some((href) => href.includes("interval=yearly"))).toBe(false);
    expect(hrefs.some((href) => href.includes("semiannual") || href.includes("quarterly"))).toBe(false);
  });

  it("keeps the value stack, testimonials, and refund wording below the card", () => {
    render(
      <PricingBelowFold
        totalLabel="29,113"
        exams={[
          { slug: "nclex", countLabel: "4,192" },
          { slug: "usmle", countLabel: "10,826" },
        ]}
        countNote="Question counts are approximate."
      />
    );

    expect(screen.getByRole("heading", { name: "Six board-prep programs. One price." })).toBeInTheDocument();
    expect(screen.getByText("$0.93 a day")).toBeInTheDocument();
    expect(screen.getByText("4,192")).toBeInTheDocument();
    expect(screen.getByText("10,826")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Paid charges are non-refundable except where the law requires a refund. Reporting a flawed question sends it for review. That review is not a refund."
      )
    ).toBeInTheDocument();
    expect(screen.getByText(PRICING_NONREFUNDABLE_NOTE)).toBeInTheDocument();
    expect(screen.getByText(/payments are non-refundable/i)).toBeInTheDocument();
    expect(screen.queryByText(/stripe/i)).not.toBeInTheDocument();
    expect(screen.getByText("Individual experiences. Results vary.")).toBeInTheDocument();
    expect(screen.getByText(/The best questions I've found for NCLEX prep/)).toBeInTheDocument();
    expect(screen.getByText("Nathan C. (NCLEX)")).toBeInTheDocument();
    expect(screen.getByText("Priscilla J. (NCLEX)")).toBeInTheDocument();
    expect(screen.getByText("N. (PA)")).toBeInTheDocument();
    expect(screen.queryByText(/Frank C\.|Nick B\.|Mag B\.|Steven/)).not.toBeInTheDocument();
    expect(screen.queryByText(/uworld|kaplan|archer|rxprep|amboss/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /start free trial, no card required/i })).toHaveAttribute(
      "href",
      PRICING_MONTHLY_TRIAL_HREF
    );
    expect(screen.queryByRole("link", { name: /^start free trial$/i })).not.toBeInTheDocument();
  });

  it("keeps interval dollar prices on the shared billing picker and drops percent-off badges", async () => {
    const user = userEvent.setup();
    render(<UpgradeIntervalChoice value="monthly" onChange={() => {}} />);

    expect(screen.queryByText(/new members/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/20% off/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/best value/i)).not.toBeInTheDocument();
    expect(screen.getByText("Save 30%")).toBeInTheDocument();
    expect(screen.getByText("$27.99/mo")).toBeInTheDocument();
    expect(screen.getByText("$235.12 · ≈ $19.59/mo")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /other billing options/i }));
    expect(screen.getAllByText("Save 30%")).toHaveLength(1);
    expect(screen.getByText("$147.79 · ≈ $24.63/mo")).toBeInTheDocument();
    expect(screen.getByText("$79.77 · ≈ $26.59/mo")).toBeInTheDocument();
  });

  it("uses the approved trial terms on a $0 monthly checkout summary", () => {
    render(
      <CheckoutOrderSummary
        pricing={buildPlanPricing("trial", "pro", "monthly")}
        discount={null}
        interval="monthly"
      />
    );

    expect(screen.getByText(APPROVED)).toBeInTheDocument();
    expect(screen.queryByText(/no card/i)).not.toBeInTheDocument();
  });

  it("does not claim $27.99/mo after a non-monthly trial selection", () => {
    render(
      <CheckoutOrderSummary
        pricing={buildPlanPricing("trial", "pro", "yearly")}
        discount={null}
        interval="yearly"
      />
    );

    expect(
      screen.getByText("5-day free trial · no payment method required")
    ).toBeInTheDocument();
    expect(screen.queryByText(/then \$27\.99\/mo/)).not.toBeInTheDocument();
    expect(screen.queryByText(/no card/i)).not.toBeInTheDocument();
  });

  it("does not show the trial line on a paid subscribe summary, even at $0", () => {
    render(
      <CheckoutOrderSummary
        pricing={buildPlanPricing("subscribe", "pro", "monthly", 100)}
        discount={null}
        interval="monthly"
      />
    );

    expect(screen.queryByText(/no payment method required/i)).not.toBeInTheDocument();
  });
});

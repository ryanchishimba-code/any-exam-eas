import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { factualYearlySavingsBadge, getBillingPlanTier } from "@/lib/billing-plans";
import { QUESTION_COUNT_AND_REPORT_NOTE } from "@/lib/legal";
import { pricingFaqItems } from "@/lib/marketing/pricing-faq";
import {
  PRICING_ANNUAL_OFFER_ENABLED,
  PRICING_FOLD_TRIAL_LINE,
  PRICING_MONTHLY_TRIAL_HREF,
  PRICING_TRUST_LINE,
} from "@/lib/marketing/pricing-page-offer";
import { formatMonthlyDailyUsd, pricingBoardRows } from "@/lib/marketing/pricing-page-model";
import { PRO_MONTHLY_PRICE_USD, PRO_YEARLY_PRICE_USD } from "@/lib/pricing-defaults";
import { buildPricingJsonLd } from "@/lib/seo/marketing-metadata";

describe("pricing offer math and schema", () => {
  it("keeps the annual total at 30 percent off twelve months of Pro", () => {
    const monthly = getBillingPlanTier("pro", "monthly");
    const yearly = getBillingPlanTier("pro", "yearly");
    const list = Math.round(PRO_MONTHLY_PRICE_USD * 12 * 100) / 100;
    expect(monthly.totalUsd).toBe(PRO_MONTHLY_PRICE_USD);
    expect(monthly.totalUsd).toBe(27.99);
    expect(PRO_YEARLY_PRICE_USD).toBe(235.12);
    expect(yearly.totalUsd).toBe(PRO_YEARLY_PRICE_USD);
    expect(yearly.totalUsd).toBe(Math.round(list * 0.7 * 100) / 100);
    expect(factualYearlySavingsBadge("pro")).toBe("Save 30%");
    expect(yearly.monthlyEquivalentUsd).toBe(19.59);
  });

  it("publishes the monthly offer and the visible FAQ", () => {
    expect(PRICING_ANNUAL_OFFER_ENABLED).toBe(false);
    const data = buildPricingJsonLd();
    const graph = data["@graph"] as Array<Record<string, unknown>>;
    const course = graph.find((node) => node["@type"] === "Course");
    const faq = graph.find((node) => node["@type"] === "FAQPage");
    const offers = course?.offers as Array<Record<string, unknown>>;
    expect(course?.name).toBe("AnyExamEasy Pro — All 6 Board Exams");
    expect(offers.map((offer) => offer.price)).toEqual(["27.99"]);
    expect(offers.map((offer) => offer.priceCurrency)).toEqual(["USD"]);
    expect(offers.map((offer) => offer.category)).toEqual(["Subscription"]);
    expect(offers.map((offer) => offer.name)).toEqual(["AnyExamEasy Pro monthly"]);
    expect(String(offers[0]?.url).endsWith(PRICING_MONTHLY_TRIAL_HREF)).toBe(true);
    const serialized = JSON.stringify(data);
    expect(serialized).not.toMatch(/883-6375|2148836375|telephone/);
    expect(serialized).not.toMatch(/235\.12|19\.59|Save 30%|Pro annual|interval=year/);
    expect(serialized).not.toMatch(/stripe/i);

    const questions = (faq?.mainEntity as Array<{ name: string; acceptedAnswer: { text: string } }>).map(
      (item) => item.name
    );
    expect(questions).toEqual(pricingFaqItems().map((item) => item.question));
    const refund = (faq?.mainEntity as Array<{ acceptedAnswer: { text: string } }>).find((item) =>
      item.acceptedAnswer.text.includes("non-refundable")
    );
    expect(refund?.acceptedAnswer.text).toBe(
      "Paid charges are non-refundable except where the law requires a refund. Reporting a flawed question sends it for review. That review is not a refund."
    );
  });

  it("server-renders the pricing H1 and plan card outside a client bailout", () => {
    const page = readFileSync(
      path.join(process.cwd(), "src/app/(marketing)/pricing/page.tsx"),
      "utf8"
    );
    const card = readFileSync(path.join(process.cwd(), "src/components/pricing/PricingTiers.tsx"), "utf8");
    expect(page).toContain("<h1>Six boards. One monthly price.</h1>");
    expect(page).not.toContain("PricingBoardHeadline");
    expect(page.indexOf("<h1>")).toBeLessThan(page.indexOf("<PricingTiers"));
    expect(card).not.toContain("use client");
    expect(card).not.toContain("useSession");
    expect(card).not.toContain("useSearchParams");
    expect(card).not.toContain("883-6375");
    expect(card).not.toContain("SupportPhoneLink");
    expect(card).not.toContain("semiannual");
    expect(card).not.toContain("quarterly");
    expect(card).not.toContain("yearly");
    expect(card).not.toContain("billing-interval");
    expect(page).toContain("QUESTION_COUNT_AND_REPORT_NOTE");
    expect(page).toContain("fraunces");
  });

  it("keeps refund wording in the FAQ and prices a day from the monthly plan", () => {
    const items = pricingFaqItems();
    expect(items.map((item) => item.question)).toEqual([
      "What is included in the free trial?",
      "What happens after the trial?",
      "Can I cancel?",
      "What is the refund policy?",
      "What is included for each board?",
      "Why does the question count say “about”?",
    ]);
    expect(items.find((item) => item.question === "What is the refund policy?")?.answer).toBe(
      "Paid charges are non-refundable except where the law requires a refund. Reporting a flawed question sends it for review. That review is not a refund."
    );
    expect(items.find((item) => item.question.startsWith("Why"))?.answer).toBe(
      QUESTION_COUNT_AND_REPORT_NOTE
    );
    expect(items.find((item) => item.question === "What happens after the trial?")?.answer).toBe(
      "The trial is 5 days, then $27.99/month. Cancel in Settings before it ends and you are not charged."
    );
    const trial = items.find((item) => item.question === "What is included in the free trial?")?.answer ?? "";
    expect(trial.match(/5-day/gi)).toHaveLength(1);
    expect(trial).toBe(
      "A 5-day free trial includes 100 practice questions across all six boards. No card required."
    );
    expect(items.find((item) => item.question === "Can I cancel?")?.answer).not.toMatch(/stripe/i);
    expect(items.map((item) => item.answer).join(" ")).not.toMatch(/you will pass|pass guarantee|24\/7|support hours/i);
    expect(PRICING_FOLD_TRIAL_LINE).toBe("5-day free trial · no card required · cancel anytime");
    expect(PRICING_FOLD_TRIAL_LINE.match(/5-day/gi)).toHaveLength(1);
    expect(PRICING_TRUST_LINE).toBe("PharmD and RN review leads · sources shown where available");
    expect(PRICING_TRUST_LINE).not.toMatch(/\bPTs?\b|\bMDs?\b|every explanation|clinician-reviewed/i);
    expect(formatMonthlyDailyUsd(27.99)).toBe("$0.93");
    expect(formatMonthlyDailyUsd(0)).toBe("");
    const rows = pricingBoardRows([
      { slug: "usmle", countLabel: "10,826" },
      { slug: "nclex", countLabel: "4,192" },
    ]);
    expect(rows.map((row) => row.label)).toEqual([
      "NCLEX",
      "USMLE Steps 1–3",
      "NAPLEX",
      "PANCE",
      "AANP FNP",
      "NPTE-PT",
    ]);
    expect(rows[0]?.countLabel).toBe("4,192");
    expect(rows[1]?.countLabel).toBe("10,826");
    expect(rows[2]?.countLabel).toBe("");
  });
});

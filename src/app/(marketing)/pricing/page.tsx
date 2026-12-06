import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { cache, Suspense } from "react";
import { NclexStickyTrialBar } from "@/components/marketing/board-landing/NclexStickyTrialBar";
import { PricingBelowFold } from "@/components/pricing/PricingBelowFold";
import { PricingReveal } from "@/components/pricing/PricingReveal";
import { PricingTiers } from "@/components/pricing/PricingTiers";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { fraunces } from "@/lib/fonts/fraunces";
import { QUESTION_COUNT_AND_REPORT_NOTE } from "@/lib/legal";
import { loadLiveBoardQuestionCounts } from "@/lib/marketing/live-board-counts";
import { loadNclexLandingCounts } from "@/lib/marketing/nclex-landing-counts";
import { pricingPageCountView } from "@/lib/marketing/pricing-page-counts";
import { loadPublicQuestionCounts } from "@/lib/marketing/public-question-count";
import { buildPricingJsonLd, buildPricingMetadata } from "@/lib/seo/marketing-metadata";
import { PRICING_MONTHLY_TRIAL_HREF } from "@/lib/marketing/pricing-page-offer";
import { formatMonthlyPrice } from "@/lib/site";
import "@/styles/pricing-page.css";

/**
 * Five-minute ISR. Query-string paywall notices render in their own Suspense
 * boundary so the H1, price, and trial link stay in the cached document.
 *
 * Board totals come from the same cached serve-gate reads as the board pages.
 * The marketing snapshot fills in only when one of those reads did not finish.
 */
export const revalidate = 300;

const loadPricingPageCounts = cache(async () => {
  const [{ display }, nclexCounts, live] = await Promise.all([
    loadPublicQuestionCounts({ dynamic: false }),
    loadNclexLandingCounts(),
    loadLiveBoardQuestionCounts(),
  ]);
  return pricingPageCountView({
    exams: display.exams,
    nclexServed: nclexCounts?.servedQuestions ?? null,
    live,
  });
});

export async function generateMetadata(): Promise<Metadata> {
  const { staticLabel } = await loadPricingPageCounts();
  return buildPricingMetadata(staticLabel || undefined);
}

const PricingQueryNotices = dynamic(() =>
  import("@/components/pricing/PricingQueryNotices").then((m) => m.PricingQueryNotices)
);

export default async function PricingPage() {
  const { exactLabel, exams } = await loadPricingPageCounts();
  const monthly = formatMonthlyPrice("pro");

  return (
    <>
      <JsonLdScript data={buildPricingJsonLd(exactLabel || undefined)} />
      <div className={`aee-pricing ${fraunces.variable}`}>
        <section className="hero">
          <div className="wrap">
            <p className="eyebrow">Pro plan</p>
            <h1>Six boards. One monthly price.</h1>
            <p className="hero-lead">
              <strong>
                All six boards for <span className="nobr">{monthly}/month</span>.
              </strong>
            </p>
            <p className="hero-sub">
              {exactLabel ? <>About {exactLabel} questions across </> : <>Practice questions across </>}
              NCLEX, <span className="nobr">USMLE Steps 1–3</span>, NAPLEX, PANCE,{" "}
              <span className="nobr">AANP FNP</span>, and NPTE-PT.
            </p>
            <div className="aee-pricing-notices">
              <Suspense fallback={null}>
                <PricingQueryNotices />
              </Suspense>
            </div>
            <PricingTiers />
          </div>
        </section>
        <PricingBelowFold
          totalLabel={exactLabel}
          exams={exams}
          countNote={QUESTION_COUNT_AND_REPORT_NOTE}
        />
        <PricingReveal />
        <NclexStickyTrialBar href={PRICING_MONTHLY_TRIAL_HREF} board="pricing" />
      </div>
    </>
  );
}

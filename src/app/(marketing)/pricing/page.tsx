import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { Suspense } from "react";
import { PricingBelowFold } from "@/components/pricing/PricingBelowFold";
import { PricingReveal } from "@/components/pricing/PricingReveal";
import { PricingTiers } from "@/components/pricing/PricingTiers";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { fraunces } from "@/lib/fonts/fraunces";
import { QUESTION_COUNT_AND_REPORT_NOTE } from "@/lib/legal";
import { loadPublicQuestionCounts } from "@/lib/marketing/public-question-count";
import { buildPricingJsonLd, buildPricingMetadata } from "@/lib/seo/marketing-metadata";
import { TRIAL_DAYS, formatMonthlyPrice } from "@/lib/site";
import "@/styles/pricing-page.css";

/**
 * Five-minute ISR. Query-string paywall notices render in their own Suspense
 * boundary so the H1, price, and trial link stay in the cached document.
 */
export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const { staticLabel } = await loadPublicQuestionCounts({ dynamic: false });
  return buildPricingMetadata(staticLabel || undefined);
}

const PricingQueryNotices = dynamic(() =>
  import("@/components/pricing/PricingQueryNotices").then((m) => m.PricingQueryNotices)
);

export default async function PricingPage() {
  const { exactLabel, display } = await loadPublicQuestionCounts({ dynamic: false });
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
                {TRIAL_DAYS} days free, then <span className="nobr">{monthly}/month</span>.{" "}
                <span className="nobr">Cancel anytime.</span>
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
          exams={display.exams}
          countNote={QUESTION_COUNT_AND_REPORT_NOTE}
        />
        <PricingReveal />
      </div>
    </>
  );
}

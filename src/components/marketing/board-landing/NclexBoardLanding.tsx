import { BoardFeatureGrid } from "@/components/marketing/board-landing/BoardFeatureGrid";
import { BoardLandingHero } from "@/components/marketing/board-landing/BoardLandingHero";
import { BoardLandingTestimonials } from "@/components/marketing/board-landing/BoardLandingTestimonials";
import { BoardPainIcons } from "@/components/marketing/board-landing/BoardPainIcons";
import { NclexHeroStats } from "@/components/marketing/board-landing/NclexHeroStats";
import { NclexWageChart } from "@/components/marketing/board-landing/NclexWageChart";
import { NclexNgnTypeChart } from "@/components/marketing/board-landing/NclexNgnTypeChart";
import { NclexReviewStrip } from "@/components/marketing/board-landing/NclexReviewStrip";
import { NclexStudentTrustBadge } from "@/components/marketing/board-landing/NclexStudentTrustBadge";
import { NclexToolkitDonutSection } from "@/components/marketing/board-landing/NclexToolkitDonutSection";
import { PracticeReviewPassFlow } from "@/components/marketing/board-landing/PracticeReviewPassFlow";
import { HomeSamplePlayer } from "@/components/marketing/elevation/HomeSamplePlayer";
import type { NclexBoardLandingRenderModel } from "@/lib/marketing/board-landing/render-payload";
import { BoardCrosswordPromo } from "@/components/marketing/board-landing/BoardCrosswordPromo";
import { BoardPublicLinks } from "@/components/marketing/board-landing/BoardPublicLinks";
import { NclexHeroSample } from "@/components/marketing/board-landing/NclexHeroSample";
import { NclexStickyTrialBar } from "@/components/marketing/board-landing/NclexStickyTrialBar";
import { FreePracticeLink } from "@/components/marketing/free-practice/FreePracticeLink";
import { BoardFreeQuizLazy } from "@/components/marketing/free-quiz/BoardFreeQuizLazy";
import { storiesBelowHero } from "@/lib/marketing/board-landing/board-hero-marketing";
import { WhyAnyExamEasy } from "@/components/marketing/WhyAnyExamEasy";
import { SessionAwareTrialCta } from "@/components/marketing/SessionAwareTrialCta";
import { BOARD_PHOTO_HERO_TRIAL_LABEL } from "@/lib/marketing/home-cta";
import { formatNclexHeroOfferLine } from "@/lib/site";

export function NclexBoardLanding({
  model,
  questionCountLabel,
}: {
  model: NclexBoardLandingRenderModel;
  questionCountLabel: string | null;
}) {
  const stories = storiesBelowHero(model.stories, model.heroTestimonial?.quote);

  return (
    <div className={`board-landing board-landing--tesla board-landing--board-flow board-landing--nclex-offer ${model.themeClass}`}>
      <BoardLandingHero
        photoHeroId="nclex"
        headline={model.h1Lead}
        subline={model.heroWhyUs}
        trialHref={model.trialHref}
        heroCtaName={model.heroCtaName}
        heroCtaLocation={model.heroCtaLocation}
        testimonial={model.heroTestimonial}
        proofFacts={[]}
        boardName={model.boardName}
        trialLabel={BOARD_PHOTO_HERO_TRIAL_LABEL}
        trialMicrocopy={formatNclexHeroOfferLine()}
        companion={<NclexWageChart />}
        afterHero={<NclexHeroStats questionLabel={questionCountLabel} />}
        trail={
          <>
      <NclexHeroSample trialHref={model.trialHref} />
      <BoardPublicLinks exam="nclex" />
      <div className="bl-band">
        <FreePracticeLink board="nclex" tone="text" />
      </div>
      <div className="bl-band bl-band--alt">
        <NclexReviewStrip />
        {stories.length > 0 ? (
          <BoardLandingTestimonials stories={stories} prominent heading={model.testimonialsHeading} />
        ) : null}
        {model.studentTrustBadge ? <NclexStudentTrustBadge badge={model.studentTrustBadge} /> : null}
      </div>

      <div className="bl-band bl-charts">
        <NclexToolkitDonutSection {...model.nclexDonut} />
        <NclexNgnTypeChart rows={model.ngnTypeRows} altText={model.ngnTypeChartAlt} />
        <PracticeReviewPassFlow />
      </div>

      <div className="bl-band bl-band--alt">
        <BoardPainIcons points={model.painPoints} />
      </div>

      <div className="bl-band">
        <BoardFreeQuizLazy board="nclex" />
      </div>
          </>
        }
      />

      <WhyAnyExamEasy board="nclex" trialHref={model.trialHref} />

      {model.features.length > 0 ? (
        <div className="bl-band">
          <BoardFeatureGrid cards={model.features} tight visual />
        </div>
      ) : null}

      {model.quickBite ? (
        <div className="bl-band bl-band--alt" id="quick-bites">
          <section className="bl-section bl-section--tight" aria-labelledby="quick-bites-heading">
            <h2 id="quick-bites-heading">Quick Bites</h2>
            <article className="bl-card bl-card--media">
              <h3 className="sr-only">{model.quickBite.title}</h3>
              <HomeSamplePlayer
                title={model.quickBite.title}
                webp={model.quickBite.webp}
                jpg={model.quickBite.jpg}
                mediaUrl={model.quickBite.mediaUrl}
                captions={model.quickBite.captions}
                imageAlt={model.quickBite.imageAlt}
              />
            </article>
          </section>
        </div>
      ) : null}

      <section className="bl-final bl-band bl-band--final" aria-labelledby="final-heading">
        <h2 id="final-heading">{model.finalHeading}</h2>
        <SessionAwareTrialCta
          trialHref={model.trialHref}
          trialLabel={BOARD_PHOTO_HERO_TRIAL_LABEL}
          signedOutCtaName={model.finalCtaName}
          location={model.finalCtaLocation}
        />
        <p className="bl-offer-line">{formatNclexHeroOfferLine()}</p>
      </section>

      <div className="bl-band bl-band--alt bl-band--faq">
        <section className="bl-section bl-section--tight" id="faq" aria-labelledby="faq-heading">
          <h2 id="faq-heading">FAQ</h2>
          <div className="bl-faq">
            {model.faqs.map((faq) => (
              <details key={faq.question}>
                <summary>
                  <h3>{faq.question}</h3>
                </summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
      <div className="bl-band">
        <BoardCrosswordPromo board="nclex" tone="text" />
      </div>
      <NclexStickyTrialBar href={model.trialHref} />
    </div>
  );
}

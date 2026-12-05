import { BoardFeatureGrid } from "@/components/marketing/board-landing/BoardFeatureGrid";
import { BoardLandingHero } from "@/components/marketing/board-landing/BoardLandingHero";
import { BoardLandingTestimonials } from "@/components/marketing/board-landing/BoardLandingTestimonials";
import { BoardPainIcons } from "@/components/marketing/board-landing/BoardPainIcons";
import { PracticeReviewPassFlow } from "@/components/marketing/board-landing/PracticeReviewPassFlow";
import { NaplexAceDonutSection } from "@/components/marketing/board-landing/NaplexAceDonutSection";
import { WhyAnyExamEasy } from "@/components/marketing/WhyAnyExamEasy";
import { BoardStatStrip } from "@/components/marketing/board-landing/BoardStatStrip";
import { HomeSamplePlayer } from "@/components/marketing/elevation/HomeSamplePlayer";
import type { NaplexBoardLandingRenderModel } from "@/lib/marketing/board-landing/render-payload";
import { BoardCrosswordPromo } from "@/components/marketing/board-landing/BoardCrosswordPromo";
import { BoardPublicLinks } from "@/components/marketing/board-landing/BoardPublicLinks";
import { FreePracticeLink } from "@/components/marketing/free-practice/FreePracticeLink";
import { BoardFreeQuizLazy } from "@/components/marketing/free-quiz/BoardFreeQuizLazy";
import { BoardAtAGlance } from "@/components/marketing/board-landing/BoardAtAGlance";
import { BoardHowItWorks, BoardTrialTimeline, BoardValueRow } from "@/components/marketing/board-landing/BoardExplainers";
import { BoardTryQuestion } from "@/components/marketing/board-landing/BoardTryQuestion";
import { NclexStickyTrialBar } from "@/components/marketing/board-landing/NclexStickyTrialBar";
import { boardHeroProofFacts, storiesBelowHero } from "@/lib/marketing/board-landing/board-hero-marketing";
import { SessionAwareTrialCta } from "@/components/marketing/SessionAwareTrialCta";
import { BOARD_PHOTO_HERO_TRIAL_LABEL } from "@/lib/marketing/home-cta";
import { formatPublicTrialOfferLine } from "@/lib/site";

export function NaplexBoardLanding({ model }: { model: NaplexBoardLandingRenderModel }) {
  const donut = model.naplexDonut;
  const stories = storiesBelowHero(model.stories, model.heroTestimonial?.quote);
  const offerLine = formatPublicTrialOfferLine();

  return (
    <div className={`board-landing board-landing--tesla board-landing--board-flow ${model.themeClass}`}>
      <BoardLandingHero
        photoHeroId="naplex"
        headline={model.h1Lead}
        subline={model.heroWhyUs}
        trialHref={model.trialHref}
        heroCtaName={model.heroCtaName}
        heroCtaLocation={model.heroCtaLocation}
        testimonial={model.heroTestimonial}
        proofFacts={boardHeroProofFacts(model.heroOffer)}
        boardName={model.boardName}
        trialLabel={BOARD_PHOTO_HERO_TRIAL_LABEL}
        trialMicrocopy={offerLine}
        trail={
          <>
      <BoardTryQuestion exam="naplex" trialHref={model.trialHref} ctaName="naplex_sample_trial" />
      <BoardValueRow board="naplex" />
      <BoardTrialTimeline />
      <BoardAtAGlance board="naplex" />
      <BoardHowItWorks />
      <p className="bl-founder">
        From the founder: “I failed my first NAPLEX attempt, then borrowed money to buy another course and retake it. Practice is what got me through.”
      </p>
      {model.quickBite ? (
        <div className="bl-band bl-band--alt" id="quick-bites">
          <section className="bl-section bl-section--tight" aria-labelledby="quick-bites-heading">
            <h2 id="quick-bites-heading">Quick Bites</h2>
            <article className="bl-card bl-card--media">
              <h3>
                {model.quickBite.title}
                <span className="bl-duration"> · {model.quickBite.duration}</span>
              </h3>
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
      <BoardPublicLinks exam="naplex" />
      <div className="bl-band">
        <FreePracticeLink board="naplex" prominent />
      </div>
      <div className="bl-band bl-band--stats">
        <BoardStatStrip stats={model.stats} label={model.statsLabel} />
      </div>

      {stories.length > 0 ? (
        <div className="bl-band bl-band--alt">
          <BoardLandingTestimonials stories={stories} prominent heading={model.testimonialsHeading} />
        </div>
      ) : null}

      {donut ? (
        <div className="bl-band">
          <NaplexAceDonutSection {...donut} />
        </div>
      ) : null}

      <div className="bl-band bl-band--alt">
        <BoardPainIcons points={model.painPoints} />
      </div>

      <div className="bl-band">
        <BoardFreeQuizLazy board="naplex" />
      </div>
          </>
        }
      />

      <WhyAnyExamEasy board="naplex" trialHref={model.trialHref} />

      {model.features.length > 0 ? (
        <div className="bl-band">
          <BoardFeatureGrid cards={model.features} tight visual />
        </div>
      ) : null}

      <div className="bl-band">
        <PracticeReviewPassFlow />
      </div>

      <section className="bl-final bl-band bl-band--final" aria-labelledby="final-heading">
        <h2 id="final-heading">{model.finalHeading}</h2>
        <SessionAwareTrialCta
          trialHref={model.trialHref}
          trialLabel={BOARD_PHOTO_HERO_TRIAL_LABEL}
          signedOutCtaName={model.finalCtaName}
          location={model.finalCtaLocation}
        />
        <p className="bl-offer-line">{offerLine}</p>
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
        <BoardCrosswordPromo board="naplex" />
      </div>
      <NclexStickyTrialBar href={model.trialHref} board="naplex" />
    </div>
  );
}

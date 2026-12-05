import Link from "next/link";
import type { ReactNode } from "react";
import { MarketingHeroActions } from "@/components/marketing/MarketingHeroActions";
import { HomeQuickBites } from "@/components/marketing/elevation/HomeQuickBites";
import { HomeFreeQuizSection } from "@/components/marketing/free-quiz/HomeFreeQuizSection";
import { HomeStickyCta } from "@/components/marketing/elevation/HomeStickyCta";
import "@/styles/home-visual.css";
import { LANDING_TRIAL_HREF } from "@/lib/landing/content";
import { formatPublicTrialOfferLine } from "@/lib/site";
import { CONSENTED_TESTIMONIAL_SEEDS } from "@/lib/testimonials/consented-seed";
import { HOME_FAQ } from "@/lib/marketing/home-faq";
import {
  HERO_TRIAL_CTA_LABEL,
  HOME_SEE_QUESTIONS_HREF,
  homeStickyCtaLabel,
  homeTrialCloseHeading,
} from "@/lib/marketing/home-cta";
import {
  formatHomeHeroSubline,
  HOME_FOUNDER_ATTRIBUTION,
  HOME_FOUNDER_QUOTE,
  HOME_HERO_DISPLAY,
  HOME_PRACTICE_HEADLINE,
} from "@/lib/marketing/legal-copy";
import { examMarketingPath, type ExamSeoKey } from "@/lib/seo/exam-config";
import { publicBoardLinks } from "@/lib/seo/public-board-links";
import { ROUTES } from "@/lib/routes";
import { LandingCta } from "@/components/landing/LandingCta";
import { WhyAnyExamEasy } from "@/components/marketing/WhyAnyExamEasy";
import { MarketingPhotoHero, MarketingPhotoHeroCopy } from "@/components/marketing/MarketingPhotoHero";

const HOME_PROOF_NAMES = ["Nathan C.", "Priscilla J.", "N., PA"] as const;

const HERO_BOARD_TILES: { slug: ExamSeoKey; label: string }[] = [
  { slug: "nclex", label: "NCLEX" },
  { slug: "naplex", label: "NAPLEX" },
  { slug: "usmle", label: "USMLE" },
  { slug: "aanp-fnp", label: "FNP" },
  { slug: "pance", label: "PANCE" },
  { slug: "npte-pt", label: "NPTE-PT" },
];

export function PublicHome({
  proof: _proof,
  heroQuestionCountLabel = null,
}: {
  proof?: ReactNode;
  ngnCaseStudies?: boolean;
  heroBand?: unknown;
  /** Floored live total — same label family as homepage metadata. */
  heroQuestionCountLabel?: string | null;
}) {
  const stickyLabel = homeStickyCtaLabel();
  const heroSubline = formatHomeHeroSubline(heroQuestionCountLabel);
  const offerLine = formatPublicTrialOfferLine();
  const heroQuotes = HOME_PROOF_NAMES.map((name) =>
    CONSENTED_TESTIMONIAL_SEEDS.find((row) => row.name === name)
  ).filter((row) => row != null);

  return (
    <div className="home-visual home-has-sticky">
      <MarketingPhotoHero
        heroId="home"
        className="home-hero"
        ariaLabelledBy="hero-heading"
        trail={null}
      >
        <MarketingPhotoHeroCopy
          headingId="hero-heading"
          title={HOME_PRACTICE_HEADLINE}
          displayLine={HOME_HERO_DISPLAY}
          subline={heroSubline}
          extra={
            <nav className="home-hero__boards" aria-label="I'm studying for">
              <p className="home-hero__boards-label">I&apos;m studying for</p>
              <ul>
                {HERO_BOARD_TILES.map((board) => (
                  <li key={board.slug} className="mkt-photo-hero__soft">
                    <Link
                      href={examMarketingPath(board.slug)}
                      className="home-hero__board-link"
                      prefetch={false}
                    >
                      {board.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          }
          actions={
            <MarketingHeroActions
              trialHref={LANDING_TRIAL_HREF}
              ctaName="hero_trial"
              ctaLocation="hero"
              seeQuestionsHref={HOME_SEE_QUESTIONS_HREF}
              showSeeQuestions={false}
              className="mkt-photo-hero__actions home-hero__actions home-hero__actions--secondary"
              trialMicrocopy={offerLine}
            />
          }
          after={
            <figure className="home-hero__founder">
              <blockquote>
                <p>{HOME_FOUNDER_QUOTE}</p>
              </blockquote>
              <figcaption>{HOME_FOUNDER_ATTRIBUTION}</figcaption>
            </figure>
          }
        />
      </MarketingPhotoHero>

      {heroQuotes.length > 0 ? (
        <section className="home-hero-proof home-hero__proof" aria-label="Students">
          {heroQuotes.map((row) => (
            <figure key={row.id}>
              <blockquote>
                <p>{row.quote}</p>
              </blockquote>
              <figcaption>
                {row.name} · {row.exam}
              </figcaption>
            </figure>
          ))}
        </section>
      ) : null}

      <section className="home-guides" aria-labelledby="home-guides-heading">
        <h2 id="home-guides-heading">Study guides and a question of the day.</h2>
        <p className="home-guides__lede">
          Each board has free practice questions, a study guide you can read with no login, and one new question every day.
        </p>
        <ul className="home-guides__list">
          {publicBoardLinks().map((board) => (
            <li key={board.id} className="home-guides__row">
              <span className="home-guides__board">{board.practiceLabel.replace(" practice questions", "")}</span>
              <span className="home-guides__links">
                <Link href={board.practiceHref}>{board.practiceLabel}</Link>
                <Link href={board.guideHref}>{board.guideLabel}</Link>
                <Link href={board.dailyHref}>{board.dailyLabel}</Link>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <WhyAnyExamEasy trialHref={LANDING_TRIAL_HREF} showQuotes={false} home />

      <HomeQuickBites />

      <HomeFreeQuizSection />

      <section
        id="faq"
        className="home-section home-section--mist home-faq home-rise"
        aria-labelledby="faq-heading"
      >
        <h2 id="faq-heading">Questions.</h2>
        <div className="home-faq__list">
          {HOME_FAQ.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
        <p className="home-faq__more-wrap">
          <Link className="home-faq__more" href={ROUTES.faq}>
            All questions
          </Link>
        </p>
      </section>

      <section className="home-close" aria-labelledby="close-heading">
        <h2 id="close-heading">{homeTrialCloseHeading()}</h2>
        <LandingCta href={LANDING_TRIAL_HREF} ctaName="home_close_trial" location="home_close">
          {HERO_TRIAL_CTA_LABEL}
        </LandingCta>
        <p className="home-offer-line">{offerLine}</p>
      </section>

      <HomeStickyCta label={stickyLabel} offer={offerLine} />
    </div>
  );
}

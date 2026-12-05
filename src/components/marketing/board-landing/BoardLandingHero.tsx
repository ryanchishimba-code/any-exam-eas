import Link from "next/link";
import { BoardHeroFoot } from "@/components/marketing/board-landing/BoardHeroFoot";
import { MarketingHeroActions } from "@/components/marketing/MarketingHeroActions";
import {
  MarketingPhotoHero,
  MarketingPhotoHeroCopy,
} from "@/components/marketing/MarketingPhotoHero";
import {
  BOARD_LANDING_HERO_QUIZ_HREF,
  boardHeroDisplayLine,
  BOARD_VALUE_PLACEHOLDER,
  type BoardHeroTestimonial,
} from "@/lib/marketing/board-landing/board-hero-marketing";
import type { MarketingPhotoHeroId } from "@/lib/marketing/marketing-photo-heroes";
import type { ReactNode } from "react";

export type BoardLandingHeroProps = {
  photoHeroId: MarketingPhotoHeroId;
  headline: string;
  subline: string;
  trialHref: string;
  heroCtaName: string;
  heroCtaLocation: string;
  testimonial: BoardHeroTestimonial | null;
  proofFacts: readonly string[];
  boardName: string;
  /** Bands that sit on the photo, ending before the features section. */
  trail?: ReactNode;
  signedIn?: boolean;
  /** Signed-out hero label. Defaults to the sitewide trial label. */
  trialLabel?: string;
  /** One line under the trial button. */
  trialMicrocopy?: string;
  /** Right side of the photo on desktop, under the button on a phone. */
  companion?: ReactNode;
  /** First band after the photo. */
  afterHero?: ReactNode;
};

export function BoardLandingHero({
  photoHeroId,
  headline,
  subline,
  trialHref,
  heroCtaName,
  heroCtaLocation,
  testimonial,
  proofFacts,
  boardName,
  trail,
  signedIn = false,
  trialLabel,
  trialMicrocopy,
  companion,
  afterHero,
}: BoardLandingHeroProps) {
  return (
    <>
      <MarketingPhotoHero
        heroId={photoHeroId}
        className={companion ? "mkt-photo-hero--with-companion" : ""}
        ariaLabelledBy="board-hero-heading"
        companion={companion}
        foot={
          <BoardHeroFoot
            testimonial={testimonial}
            proofFacts={proofFacts}
            boardName={boardName}
          />
        }
      >
        <MarketingPhotoHeroCopy
          headingId="board-hero-heading"
          title={headline}
          displayLine={boardHeroDisplayLine(photoHeroId)}
          subline={subline}
          extra={
            <p className="mkt-photo-hero__identity">
              {photoHeroId === "nclex"
                ? "Practice the calls you will make once you earn your RN."
                : BOARD_VALUE_PLACEHOLDER}
            </p>
          }
          actions={
            <MarketingHeroActions
              trialHref={trialHref}
              ctaName={heroCtaName}
              ctaLocation={heroCtaLocation}
              seeQuestionsHref={BOARD_LANDING_HERO_QUIZ_HREF}
              showSeeQuestions={false}
              className="mkt-photo-hero__actions"
              signedIn={signedIn}
              trialLabel={trialLabel}
              trialMicrocopy={trialMicrocopy}
            />
          }
        />
      </MarketingPhotoHero>
      <nav className="bl-band bl-board-utility" aria-label="AnyExamEasy">
        <Link href="/about">About AnyExamEasy</Link>
        <span aria-hidden> · </span>
        <Link href="/daily">Free daily practice question</Link>
      </nav>
      {afterHero}
      {trail}
    </>
  );
}

import { TRIAL_DAYS } from "@/lib/billing-config";
import type { BoardSlug } from "@/lib/marketing/board-landing/board-theme";
import {
  PANCE_HERO_TESTIMONIAL_SEED_ID,
  consentedSeedById,
} from "@/lib/testimonials/consented-seed";

const panceHeroTestimonialSeed = consentedSeedById(PANCE_HERO_TESTIMONIAL_SEED_ID);
if (!panceHeroTestimonialSeed) {
  throw new Error(`Missing consented seed: ${PANCE_HERO_TESTIMONIAL_SEED_ID}`);
}

export const BOARD_LANDING_HERO_TRIAL_LABEL = `Start ${TRIAL_DAYS}-day free trial`;

export const BOARD_LANDING_HERO_QUIZ_LABEL = "Try the free quiz";

export const BOARD_LANDING_HERO_QUIZ_HREF = "#quiz";

/** Large line under the NCLEX h1. The h1 stays the SEO eyebrow. */
export const NCLEX_HERO_DISPLAY_LINE = "Walk into your NCLEX ready.";

/**
 * Temporary display lines. Each names the exam and makes no pass promise.
 * Board-specific lines replace these next.
 */
export const BOARD_HERO_DISPLAY_PLACEHOLDER: Record<BoardSlug, string> = {
  nclex: NCLEX_HERO_DISPLAY_LINE,
  naplex: "NAPLEX practice, with a rationale for every choice.",
  usmle: "USMLE practice, with a rationale for every choice.",
  pance: "PANCE practice, with a rationale for every choice.",
  "aanp-fnp": "FNP practice, with a rationale for every choice.",
  "npte-pt": "NPTE-PT practice, with a rationale for every choice.",
};

/** Temporary value line under the hero. Not a wage claim and not a pass promise. */
export const BOARD_VALUE_PLACEHOLDER =
  "Practice on this exam's outline. A rationale for every choice.";

/** Public PANCE quote. Shorter than the consented seed; the seed text stays in the database. */
export const PANCE_PUBLIC_QUOTE =
  "A question bank and videos for PANCE. I would recommend it to future PAs.";

export type BoardHeroTestimonial = {
  name: string;
  quote: string;
  /** Board label shown beside the name. */
  board: string;
};

export type BoardHeroMarketingCopy = {
  headline: string;
  subline: string;
  testimonial: BoardHeroTestimonial | null;
};

const BOARD_HERO_MARKETING: Record<BoardSlug, BoardHeroMarketingCopy> = {
  nclex: {
    headline: "NCLEX-RN practice questions with rationales",
    subline: "Next Gen case studies and CAT-style practice tests, built on the current test plan.",
    testimonial: {
      name: "Nathan C.",
      quote: "The best questions I've found for NCLEX prep.",
      board: "NCLEX-RN",
    },
  },
  naplex: {
    headline: "NAPLEX questions for the calculations and the drugs.",
    subline: "Calculations, drug vignettes, and the work behind each answer.",
    testimonial: null,
  },
  usmle: {
    headline: "USMLE vignettes for Step 1, Step 2 CK, and Step 3.",
    subline: "Step 1, Step 2 CK, and Step 3. A rationale for every choice.",
    testimonial: null,
  },
  "aanp-fnp": {
    headline: "AANP FNP vignettes across the lifespan, explained.",
    subline: "Lifespan vignettes, with a rationale for every choice.",
    testimonial: null,
  },
  pance: {
    headline: "PANCE vignettes that show where the reasoning slips.",
    subline: "Organ-system vignettes, with a rationale for every choice.",
    testimonial: {
      name: panceHeroTestimonialSeed.name,
      quote: PANCE_PUBLIC_QUOTE,
      board: "PANCE",
    },
  },
  "npte-pt": {
    headline: "NPTE-PT questions that explain the clinical why.",
    subline: "Clinical scenarios, with a rationale for every choice.",
    testimonial: null,
  },
};

export function boardHeroDisplayLine(id: string): string | undefined {
  if (id in BOARD_HERO_DISPLAY_PLACEHOLDER) {
    return BOARD_HERO_DISPLAY_PLACEHOLDER[id as BoardSlug];
  }
  return undefined;
}

export function boardHeroMarketingCopy(slug: BoardSlug): BoardHeroMarketingCopy {
  return BOARD_HERO_MARKETING[slug];
}

/** Drop the hero quote from the band under the photo so it is not shown twice. */
export function storiesBelowHero<T extends { quote: string }>(
  stories: readonly T[],
  heroQuote: string | null | undefined
): T[] {
  if (!heroQuote) return [...stories];
  return stories.filter((story) => story.quote !== heroQuote);
}

/** Factual stand-in for boards with no consented review. Omits a count when it is unknown. */
export function boardHeroProofFacts(
  offer: { liveQuestions: string | null; proPrice: string } | null | undefined
): string[] {
  const facts: string[] = [];
  const count = offer?.liveQuestions?.trim();
  if (count) facts.push(`${count} questions`);
  facts.push("Cited rationales");
  facts.push(`${TRIAL_DAYS}-day free trial, no card required`);
  return facts;
}

type BoardHeroModelFields = {
  h1Lead: string;
  h1Accent: string;
  heroWhyUs: string;
  heroTestimonial: BoardHeroTestimonial | null;
};

/** Marketing hero copy for the six board hub pages (does not change meta title or JSON-LD). */
export function withBoardHeroMarketing<T extends BoardHeroModelFields>(slug: BoardSlug, model: T): T {
  const copy = boardHeroMarketingCopy(slug);
  return {
    ...model,
    h1Lead: copy.headline,
    h1Accent: "",
    heroWhyUs: copy.subline,
    heroTestimonial: copy.testimonial,
  };
}

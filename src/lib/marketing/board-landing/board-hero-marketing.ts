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
  naplex: "Master the math. Know the drugs.",
  usmle: "Study in the time you actually have.",
  pance: "Ready for all five hours.",
  "aanp-fnp": "Study between shifts.",
  "npte-pt": "Keep every system sharp.",
};

export const BOARD_VALUE_POINTS: Record<BoardSlug, readonly string[]> = {
  nclex: [
    "Next Gen case studies in the same bank as the multiple choice.",
    "A rationale for every choice.",
    "Month to month. Stop when you are done.",
  ],
  naplex: [
    "Every calculation walked through from the amounts to the final volume.",
    "Drug vignettes on the current NABP outline.",
    "Month to month. Stop after the exam. No big prepaid course.",
  ],
  usmle: [
    "Step 1 mechanisms, in short sessions.",
    "Step 2 CK reasoning you can do on a rotation.",
    "Step 3 questions around residency. One plan covers all three.",
  ],
  pance: [
    "Timed blocks on the current NCCPA blueprint.",
    "A rationale for every choice.",
    "The same plan from rotations through test day.",
  ],
  "aanp-fnp": [
    "Short primary-care sessions across the lifespan.",
    "Written for the AANP FNP exam, not ANCC.",
    "Built for nurses who study after a shift.",
  ],
  "npte-pt": [
    "Clinical scenarios beyond musculoskeletal.",
    "Anatomy Explorer next to special tests and gait.",
    "Sessions that fit around clinicals.",
  ],
};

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
      board: "NCLEX-RN student",
    },
  },
  naplex: {
    headline: "NAPLEX practice questions with rationales",
    subline:
      "Every calculation walked through step by step, from a pharmacist who failed his first NAPLEX.",
    testimonial: null,
  },
  usmle: {
    headline: "USMLE practice questions with rationales",
    subline: "Short sessions for Step 1, Step 2 CK and Step 3 that fit class, rotations or call.",
    testimonial: null,
  },
  "aanp-fnp": {
    headline: "AANP FNP practice questions with rationales",
    subline: "Short primary-care sessions across the lifespan, built for working nurses.",
    testimonial: null,
  },
  pance: {
    headline: "PANCE practice questions with rationales",
    subline: "Timed blocks on the current NCCPA blueprint, from rotations to test day.",
    testimonial: {
      name: panceHeroTestimonialSeed.name,
      quote: PANCE_PUBLIC_QUOTE,
      board: "PANCE",
    },
  },
  "npte-pt": {
    headline: "NPTE-PT practice questions with rationales",
    subline: "Clinical scenarios beyond musculoskeletal, made to fit around clinicals.",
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

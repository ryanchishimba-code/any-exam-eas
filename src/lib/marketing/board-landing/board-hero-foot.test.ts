import { describe, expect, it } from "vitest";
import { CONSENTED_TESTIMONIAL_SEEDS } from "@/lib/testimonials/consented-seed";
import { TESTIMONIAL_RESULTS_NOTE } from "@/lib/marketing/legal-copy";
import {
  boardHeroMarketingCopy,
  boardHeroProofFacts,
  PANCE_PUBLIC_QUOTE,
  storiesBelowHero,
} from "@/lib/marketing/board-landing/board-hero-marketing";

const seedQuote = (name: string) =>
  CONSENTED_TESTIMONIAL_SEEDS.find((row) => row.name === name)?.quote;

describe("board hero foot", () => {
  it("uses the consented quote already on the site", () => {
    expect(boardHeroMarketingCopy("nclex").testimonial).toEqual({
      name: "Nathan C.",
      quote: seedQuote("Nathan C."),
      board: "NCLEX-RN student",
    });
    expect(boardHeroMarketingCopy("naplex").testimonial).toBeNull();
    expect(boardHeroMarketingCopy("pance").testimonial?.name).toBe("N., PA");
    expect(boardHeroMarketingCopy("pance").testimonial?.quote).toBe(PANCE_PUBLIC_QUOTE);
    expect(boardHeroMarketingCopy("aanp-fnp").testimonial).toBeNull();
    expect(boardHeroMarketingCopy("usmle").testimonial).toBeNull();
    expect(boardHeroMarketingCopy("npte-pt").testimonial).toBeNull();
    expect(TESTIMONIAL_RESULTS_NOTE).toBe("Individual experiences. Results vary.");
  });

  it("keeps the hero quote out of the band below the photo", () => {
    const stories = [
      { name: "Nathan C.", quote: "The best questions I've found for NCLEX prep." },
      { name: "Priscilla J.", quote: "I wish I'd found AnyExamEasy sooner. It would have saved me from wasting money on other prep." },
    ];
    expect(storiesBelowHero(stories, stories[0]?.quote).map((story) => story.name)).toEqual([
      "Priscilla J.",
    ]);
    expect(storiesBelowHero(stories, null)).toHaveLength(2);
  });

  it("builds a factual chip from the live count, with no price and no invented review", () => {
    expect(
      boardHeroProofFacts({ liveQuestions: "1,240", proPrice: "$27.99/mo" })
    ).toEqual(["1,240 questions", "Cited rationales", "5-day free trial, no card required"]);
    expect(boardHeroProofFacts({ liveQuestions: null, proPrice: "$27.99/mo" })).toEqual([
      "Cited rationales",
      "5-day free trial, no card required",
    ]);
    expect(boardHeroProofFacts(null).join(" ")).not.toMatch(/\bpass\b/i);
  });
});

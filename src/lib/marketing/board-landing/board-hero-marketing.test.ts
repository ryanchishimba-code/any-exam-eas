import { describe, expect, it } from "vitest";
import {
  boardHeroMarketingCopy,
  BOARD_LANDING_HERO_QUIZ_LABEL,
  NCLEX_HERO_DISPLAY_LINE,
} from "@/lib/marketing/board-landing/board-hero-marketing";

describe("boardHeroMarketingCopy", () => {
  it("matches approved hero headlines and sublines", () => {
    expect(boardHeroMarketingCopy("nclex").headline).toBe(
      "NCLEX-RN practice questions with rationales"
    );
    expect(NCLEX_HERO_DISPLAY_LINE).toBe("Walk into your NCLEX ready.");
    expect(boardHeroMarketingCopy("nclex").subline).toMatch(/Next Gen case studies/i);
    expect(boardHeroMarketingCopy("nclex").subline).not.toMatch(/\bpass\b/i);
    expect(boardHeroMarketingCopy("usmle").subline).not.toMatch(/flashcard|NGN|case stud/i);
    expect(boardHeroMarketingCopy("npte-pt").subline).not.toMatch(/flashcard|NGN/i);
    expect(boardHeroMarketingCopy("naplex").headline).toBe(
      "NAPLEX questions for the calculations and the drugs."
    );
    expect(boardHeroMarketingCopy("naplex").subline).toMatch(/calculations/i);
    expect(boardHeroMarketingCopy("pance").headline).toMatch(/^PANCE /);
    expect(boardHeroMarketingCopy("aanp-fnp").headline).toMatch(/AANP FNP/);
    expect(boardHeroMarketingCopy("npte-pt").headline).toMatch(/^NPTE-PT /);
    expect(boardHeroMarketingCopy("usmle").testimonial).toBeNull();
    expect(boardHeroMarketingCopy("naplex").testimonial).toBeNull();
    expect(boardHeroMarketingCopy("aanp-fnp").testimonial).toBeNull();
    expect(boardHeroMarketingCopy("npte-pt").testimonial).toBeNull();
    expect(BOARD_LANDING_HERO_QUIZ_LABEL).toBe("Try the free quiz");
    expect(boardHeroMarketingCopy("pance").testimonial).toEqual({
      name: "N., PA",
      quote: "A question bank and videos for PANCE. I would recommend it to future PAs.",
      board: "PANCE",
    });
  });
});

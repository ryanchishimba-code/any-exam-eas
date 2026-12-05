import { describe, expect, it } from "vitest";
import {
  isStudyGuideCallback,
  studyGuideOfferCards,
  studyGuideTrialLine,
} from "./study-guide-offer";

describe("study guide offer copy", () => {
  it("states the 5-day trial and monthly price without a discount", () => {
    const line = studyGuideTrialLine();
    expect(line).toMatch(/5-day free trial/i);
    expect(line).toMatch(/no payment method/i);
    expect(line).toMatch(/\$27\.99\/mo/);
    expect(line).not.toMatch(/%/);
  });

  it("links each book to the public study guide, plus trial or sign-in", () => {
    const cards = studyGuideOfferCards();
    expect(cards.map((card) => card.exam)).toEqual(["nclex", "naplex", "aanp-fnp", "pance"]);
    for (const card of cards) {
      expect(card.readHref).toBe(`/${card.exam}-study-guide`);
      expect(card.readLabel.toLowerCase()).toContain("study guide");
      expect(card.trialHref).toContain("/signup?plan=trial");
      expect(card.trialHref).not.toContain("/study-guide");
      expect(card.signInHref).toMatch(/^\/login\?callbackUrl=/);
      expect(card.body).toMatch(/bookmarks and highlights/i);
      expect(card.body).not.toMatch(/no payment method required/);
    }
  });

  it("recognizes study-guide login callbacks", () => {
    expect(isStudyGuideCallback("/nclex/study-guide/cardiac")).toBe(true);
    expect(isStudyGuideCallback("/naplex/study-guide")).toBe(true);
    expect(isStudyGuideCallback("/pance/study-guide/cardiovascular")).toBe(true);
    expect(isStudyGuideCallback("/dashboard")).toBe(false);
  });
});

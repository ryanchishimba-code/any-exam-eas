import { describe, expect, it } from "vitest";
import { nclexReviewLines, NCLEX_REVIEW_HEADING } from "@/lib/marketing/nclex-review-strip";

describe("NCLEX review strip", () => {
  it("names the review steps and the RN already on the site", () => {
    expect(NCLEX_REVIEW_HEADING).toBe("How questions are reviewed");
    expect(nclexReviewLines()).toEqual([
      "Each answer key is checked against current clinical guidelines.",
      "Two independent checks come before a question is shown.",
      "Nursing review is led by Ileen Chishimba, RN.",
    ]);
    const text = nclexReviewLines().join(" ");
    expect(text).not.toMatch(/pass rate|guarantee|UWorld|Archer|24\/7|phone/i);
  });
});

import { describe, expect, it } from "vitest";
import { CONSENTED_TESTIMONIAL_SEEDS } from "./consented-seed";
import { landingTestimonialStories } from "./landing-stories";

describe("landingTestimonialStories", () => {
  it("uses consented seeds when the database is empty", () => {
    const stories = landingTestimonialStories([], "nclex");
    expect(stories.map((story) => story.name)).toEqual(["Nathan C.", "Priscilla J."]);
  });

  it("shows PANCE seeds on /pance only", () => {
    const stories = landingTestimonialStories([], "pance");
    expect(stories.map((story) => story.name)).toEqual(["N., PA"]);
    expect(stories[0]?.quote).toBe(
      "A question bank and videos for PANCE. I would recommend it to future PAs."
    );
  });

  it("does not show unconsented NAPLEX or FNP names", () => {
    expect(landingTestimonialStories([], "naplex")).toEqual([]);
    expect(landingTestimonialStories([], "aanp-fnp")).toEqual([]);
    expect(landingTestimonialStories([], "usmle")).toEqual([]);
    expect(landingTestimonialStories([], "npte-pt")).toEqual([]);
  });

  it("hides Nick B. on PANCE while keeping his seed row", () => {
    const pance = landingTestimonialStories([], "pance");
    expect(pance.some((story) => story.name === "Nick B.")).toBe(false);
    expect(CONSENTED_TESTIMONIAL_SEEDS.some((row) => row.name === "Nick B.")).toBe(true);
  });
});

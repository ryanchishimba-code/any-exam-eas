import { describe, expect, it } from "vitest";
import { examHeaderShowsStudyHints } from "@/lib/full-exam/exam-header-hints";

describe("examHeaderShowsStudyHints", () => {
  it("hides coaching and category names on every locked full exam", () => {
    expect(examHeaderShowsStudyHints({ liveAdaptive: true })).toBe(false);
    expect(examHeaderShowsStudyHints({ nclexExamMode: true })).toBe(false);
    expect(examHeaderShowsStudyHints({ liveAdaptive: true, nclexExamMode: true })).toBe(false);
  });

  it("keeps them on a short practice sitting", () => {
    expect(examHeaderShowsStudyHints({})).toBe(true);
    expect(examHeaderShowsStudyHints({ liveAdaptive: false, nclexExamMode: false })).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { trialDayOneCue } from "@/lib/trial/trial-status";
import {
  inferTrialStartHereStep,
  isBrandNewTrialStart,
} from "@/lib/trial/trial-start-here";

describe("day-one trial start", () => {
  it("writes the trial cue with a singular day", () => {
    expect(
      trialDayOneCue({ questionsUsed: 0, questionLimit: 100, daysRemaining: 5 })
    ).toBe("0 of 100 questions · 5 days left");
    expect(
      trialDayOneCue({ questionsUsed: 17, questionLimit: 100, daysRemaining: 1 })
    ).toBe("17 of 100 questions · 1 day left");
    expect(
      trialDayOneCue({ questionsUsed: 0, questionLimit: 100, daysRemaining: 0 })
    ).toBe("0 of 100 questions · Last day");
  });

  it("shows the first action only for a new trial that has not answered", () => {
    expect(
      isBrandNewTrialStart({
        role: "trial",
        hasTrialEnd: true,
        questionsAnswered: 0,
        startHereStatus: null,
      })
    ).toBe(true);
    expect(
      isBrandNewTrialStart({
        role: "subscriber",
        hasTrialEnd: true,
        questionsAnswered: 0,
      })
    ).toBe(false);
    expect(
      isBrandNewTrialStart({
        role: "trial",
        hasTrialEnd: true,
        questionsAnswered: 1,
      })
    ).toBe(false);
    expect(
      isBrandNewTrialStart({
        role: "trial",
        hasTrialEnd: true,
        questionsAnswered: 0,
        startHereStatus: "dismissed",
      })
    ).toBe(false);
  });

  it("moves the start-here path forward after the first saved answer", () => {
    expect(
      inferTrialStartHereStep({
        record: null,
        accountAttemptCount: null,
        questionsAnswered: 0,
      })
    ).toBe(1);
    expect(
      inferTrialStartHereStep({
        record: null,
        accountAttemptCount: null,
        questionsAnswered: 4,
      })
    ).toBe(2);
  });
});

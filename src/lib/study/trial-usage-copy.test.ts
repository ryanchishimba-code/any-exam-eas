import { describe, expect, it } from "vitest";
import { TRIAL_LIFETIME_QUESTIONS } from "@/lib/billing-config";
import {
  trialDayPhrase,
  trialUsageCompactLine,
  trialUsageFullLine,
  trialUsageRunningLow,
} from "@/lib/study/trial-usage-copy";

describe("trial usage banner copy", () => {
  it("uses the lifetime balance and pluralizes day", () => {
    expect(TRIAL_LIFETIME_QUESTIONS).toBe(100);
    expect(trialUsageCompactLine(40, 5)).toBe("Trial: 40 of 100 questions left · 5 days left");
    expect(trialUsageCompactLine(1, 1)).toBe("Trial: 1 of 100 questions left · 1 day left");
    expect(trialUsageCompactLine(0, 0)).toBe("Trial: 0 of 100 questions left · 0 days left");
    expect(trialDayPhrase(1)).toBe("1 day");
    expect(trialDayPhrase(5)).toBe("5 days");
  });

  it("shows used of 100 in the full line", () => {
    expect(trialUsageFullLine(12, 5)).toBe("12/100 used · 5 days left");
    expect(trialUsageFullLine(1, 1)).toBe("1/100 used · 1 day left");
    expect(trialUsageFullLine(100, 2)).toBe("100/100 used · 2 days left");
  });

  it("does not write 1 questions or 1 days", () => {
    const lines = [
      trialUsageCompactLine(1, 1),
      trialUsageCompactLine(40, 5),
      trialUsageFullLine(1, 1),
      trialUsageFullLine(0, 0),
    ];
    for (const line of lines) {
      expect(line).not.toContain("1 questions");
      expect(line).not.toContain("1 days");
      expect(line).not.toMatch(/questions left today|questions\/day|per session|short timed drills|Today:/);
    }
  });

  it("marks running-low at 20 questions left", () => {
    expect(trialUsageRunningLow(20)).toBe(true);
    expect(trialUsageRunningLow(1)).toBe(true);
    expect(trialUsageRunningLow(0)).toBe(true);
    expect(trialUsageRunningLow(21)).toBe(false);
    expect(trialUsageRunningLow(100)).toBe(false);
    expect(trialUsageRunningLow(null)).toBe(false);
  });
});
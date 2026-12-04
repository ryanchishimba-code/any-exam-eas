import { describe, expect, it } from "vitest";
import {
  TRIAL_NEXT_PRIMARY_LABEL,
  buildTrialNextStepModel,
  trialNextUsageLine,
} from "@/lib/trial/trial-next-step";

describe("trial next step", () => {
  it("names one primary action and the paid plan", () => {
    const model = buildTrialNextStepModel({
      examSlug: "nclex",
      fieldId: "nursing",
      questionsUsed: 12,
      trialEndsAt: new Date("2026-12-09T12:00:00.000Z"),
      now: new Date("2026-12-04T12:00:00.000Z"),
    });
    expect(TRIAL_NEXT_PRIMARY_LABEL).toBe("Keep going: next 10 questions");
    expect(model.usageLine).toBe("12 of 100 questions used · 5 days left");
    expect(model.upgradeLabel).toBe("Upgrade for $27.99/month");
    expect(model.cancelLine).toBe("Cancel anytime.");
    expect(model.upgradeHref).toContain("/checkout?");
    expect(model.upgradeHref).toContain("tier=pro");
    expect(model.practiceHref).toContain("count=10");
    expect(model.practiceHref).toContain("autostart=1");
    expect(`${model.upgradeLabel}. ${model.cancelLine}`).not.toMatch(/pass|guarantee|competitor|24\/7/i);
  });

  it("uses the singular day", () => {
    expect(trialNextUsageLine(100, 100, 1)).toBe("100 of 100 questions used · 1 day left");
  });
});

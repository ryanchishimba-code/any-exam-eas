import { describe, expect, it } from "vitest";
import {
  buildMidTrialStudyNudge,
  buildTrialEndingBillingNote,
  dashboardEmailUrl,
  trialEndingContinueLine,
  upgradeEmailUrl,
} from "@/lib/email/trial-lifecycle-emails";

describe("trial lifecycle email URLs", () => {
  it("builds dashboard link from app base", () => {
    expect(dashboardEmailUrl()).toMatch(/\/dashboard$/);
  });

  it("builds upgrade links with email context", () => {
    expect(upgradeEmailUrl("welcome")).toContain("/pricing?");
    expect(upgradeEmailUrl("welcome")).toContain("from=email-welcome");
    expect(upgradeEmailUrl("welcome")).toContain("highlight=pro");
    expect(upgradeEmailUrl("trial-ending")).toContain("/checkout?");
    expect(upgradeEmailUrl("trial-ending")).toContain("plan=subscribe");
    expect(upgradeEmailUrl("trial-ending")).toContain("from=email-trial-ending");
    expect(upgradeEmailUrl("trial-ended")).toContain("/checkout?");
    expect(upgradeEmailUrl("trial-ended")).toContain("plan=subscribe");
    expect(upgradeEmailUrl("trial-ended")).toContain("from=email-trial-ended");
  });
});

describe("trial ending continue line", () => {
  it("states the monthly price, how to cancel, and that a card-free trial is not charged", () => {
    const line = trialEndingContinueLine();
    expect(line).toContain("Pro is $27.99/month, billed monthly.");
    expect(line).toContain("Cancel anytime in Settings");
    expect(line).toContain("/settings");
    expect(line).toContain("No card is on file, so nothing will be charged automatically.");
    expect(line).not.toMatch(/hurry|ends soon|last chance|only \d+ left/i);
    expect(trialEndingContinueLine(true)).toContain("Cancel anytime in Settings");
    expect(trialEndingContinueLine(true)).not.toContain("nothing will be charged automatically");
  });
});

describe("mid-trial study nudge", () => {
  it("uses one title for the subject and the heading, and names the board", () => {
    const message = buildMidTrialStudyNudge({
      name: "Jordan",
      examName: "NCLEX",
      startUrl: "https://www.anyexameasy.com/question-bank?field=nursing&mode=bank&count=10",
    });
    expect(message.subject).toBe("Start 10 NCLEX questions");
    expect(message.html).toContain(">Start 10 NCLEX questions<");
    expect(message.text).toContain("have not answered a NCLEX question yet");
    expect(message.text).toContain("About 2 to 3 days");
    expect(message.text).not.toMatch(/two days left/i);
    expect(message.text).not.toMatch(/upgrade/i);
    expect(message.text).toContain("does not guarantee a score");
    expect(message.text).not.toMatch(/NAPLEX|PANCE|USMLE|Step 2|six boards/i);
  });

  it("stays generic when no exam is saved", () => {
    const message = buildMidTrialStudyNudge({
      name: "Jordan",
      startUrl: "https://www.anyexameasy.com/select-exam",
    });
    expect(message.subject).toBe("Start 10 practice questions");
    expect(message.text).toContain("Choose your exam");
    expect(`${message.subject} ${message.text}`).not.toMatch(/NCLEX|NAPLEX|PANCE|USMLE|FNP|NPTE|Step 2/i);
  });
});

describe("trial ending billing note", () => {
  it("omits the checkout payment-method sentence for card-free trials", () => {
    const note = buildTrialEndingBillingNote({
      legacyStripeTrial: false,
      planInterval: "monthly",
      amountUsd: 27.99,
    });
    expect(note.html).toBe("");
    expect(note.text).toBe("");
    expect(`${note.html} ${note.text}`).not.toContain("You added a payment method at checkout");

    const missingFlag = buildTrialEndingBillingNote({
      planInterval: "monthly",
      amountUsd: 27.99,
    });
    expect(missingFlag.html).not.toContain("You added a payment method at checkout");
  });

  it("keeps the payment-method sentence for a legacy Stripe trial", () => {
    const note = buildTrialEndingBillingNote({
      legacyStripeTrial: true,
      planInterval: "monthly",
      amountUsd: 27.99,
    });
    expect(note.html).toContain("You added a payment method at checkout");
    expect(note.text).toContain("Payment note:");
  });
});

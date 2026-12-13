import { describe, expect, it } from "vitest";
import { resolvePostLoginDestination } from "./post-login-routing";

describe("resolvePostLoginDestination", () => {
  it("honors /select-exam callback before paywall", () => {
    expect(
      resolvePostLoginDestination("/select-exam", { hasAccess: false }, null)
    ).toBe("/select-exam");
  });

  it("honors /select-exam?switch=1 for subscribed users", () => {
    expect(
      resolvePostLoginDestination("/select-exam?switch=1", { hasAccess: true }, "nclex")
    ).toBe("/select-exam?switch=1");
  });

  it("routes subscribed users to dashboard even without a saved exam", () => {
    expect(
      resolvePostLoginDestination("/dashboard", { hasAccess: true }, null)
    ).toBe("/dashboard");
  });

  it("falls back to dashboard when subscription status is still loading", () => {
    expect(resolvePostLoginDestination("/dashboard", null, null)).toBe("/dashboard");
  });

  it("routes free-tier users with app access to dashboard", () => {
    expect(
      resolvePostLoginDestination(
        "/dashboard",
        { hasAccess: false, hasAppAccess: true, status: "trial_expired" },
        "nclex"
      )
    ).toBe("/dashboard");
  });

  it("sends inactive users without an exam to reactivate, not select-exam", () => {
    expect(
      resolvePostLoginDestination("/dashboard", { hasAccess: false }, null)
    ).toBe("/settings?reactivate=1");
  });

  it("sends inactive users without an exam to checkout when provided", () => {
    expect(
      resolvePostLoginDestination(
        "/dashboard",
        {
          hasAccess: false,
          reactivation: {
            method: "checkout",
            checkoutPath: "/checkout?plan=trial&tier=pro&interval=yearly&reactivate=1",
          },
        },
        null
      )
    ).toBe("/checkout?plan=trial&tier=pro&interval=yearly&reactivate=1");
  });

  it("sends lapsed users to settings reactivate by default", () => {
    expect(
      resolvePostLoginDestination("/dashboard", { hasAccess: false }, "nclex")
    ).toBe("/settings?reactivate=1");
  });

  it("sends returning users to subscribe checkout when reactivation says checkout", () => {
    expect(
      resolvePostLoginDestination(
        "/dashboard",
        {
          hasAccess: false,
          reactivation: {
            method: "checkout",
            checkoutPath: "/checkout?plan=subscribe&interval=yearly&reactivate=1",
          },
        },
        "nclex"
      )
    ).toBe("/checkout?plan=subscribe&interval=yearly&reactivate=1");
  });

  it("sends past_due users to billing settings", () => {
    expect(
      resolvePostLoginDestination(
        "/dashboard",
        {
          hasAccess: false,
          status: "past_due",
          reactivation: {
            method: "update_payment",
            settingsPath: "/settings?billing=past_due",
          },
        },
        "nclex"
      )
    ).toBe("/settings?billing=past_due");
  });

  it("returns a learner to Quick Bites after sign-in", () => {
    for (const path of [
      "/nclex/quick-bites",
      "/naplex/quick-bites",
      "/aanp-fnp/quick-bites",
      "/pance/quick-bites",
    ]) {
      expect(resolvePostLoginDestination(path, { hasAccess: true }, "nclex")).toBe(path);
      expect(
        resolvePostLoginDestination(path, { hasAccess: false, hasAppAccess: true, status: "trialing" }, "nclex")
      ).toBe(path);
    }
  });

  it("returns a learner to a board feed after sign-in", () => {
    for (const path of [
      "/study-tools/pance/feed",
      "/study-tools/npte-pt/feed",
      "/study-tools/nclex/feed",
      "/study-tools/naplex/feed",
      "/study-tools/aanp-fnp/feed",
    ]) {
      expect(resolvePostLoginDestination(path, { hasAccess: true }, "nclex")).toBe(path);
      expect(
        resolvePostLoginDestination(path, { hasAccess: false, hasAppAccess: true, status: "trialing" }, "nclex")
      ).toBe(path);
    }
  });

  it("returns a learner to the PANCE feed after sign-in", () => {
    expect(
      resolvePostLoginDestination("/study-tools/pance/feed", { hasAccess: true }, "pance")
    ).toBe("/study-tools/pance/feed");
    expect(
      resolvePostLoginDestination(
        "/study-tools/pance/feed",
        { hasAccess: false, hasAppAccess: true, status: "trialing" },
        "pance"
      )
    ).toBe("/study-tools/pance/feed");
  });

  it("still opens the dashboard for a question-bank callback when an exam is saved", () => {
    expect(
      resolvePostLoginDestination("/question-bank", { hasAccess: true }, "pance")
    ).toBe("/dashboard");
  });

  it("keeps the first 10-question set after signup when the exam is already saved", () => {
    const firstSet =
      "/question-bank?field=nursing&mode=bank&subjectId=__mixed__&count=10&autostart=1";
    expect(resolvePostLoginDestination(firstSet, { hasAccess: true, status: "trialing" }, "nclex")).toBe(
      firstSet
    );
  });

  it("returns dashboard for subscribed users with an exam", () => {
    expect(
      resolvePostLoginDestination("/dashboard", { hasAccess: true }, "usmle")
    ).toBe("/dashboard");
  });

  it("maps legacy study-hub callback to dashboard", () => {
    expect(
      resolvePostLoginDestination("/study-hub", { hasAccess: true }, "nclex")
    ).toBe("/dashboard");
  });
});

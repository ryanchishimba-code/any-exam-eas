import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StudyUsageBanner } from "@/components/study/StudyUsageBanner";

const limits = { maxPerSession: 15, maxTimedExamLength: null };

function mockUsage(body: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => body,
    }))
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("StudyUsageBanner trial copy", () => {
  it("shows the lifetime balance in the compact view", async () => {
    mockUsage({
      plan: "trial",
      usedToday: 40,
      remainingToday: null,
      dailyLimit: null,
      usedTrialTotal: 60,
      remainingTrialTotal: 40,
      trialLimit: 100,
      trialDaysRemaining: 5,
      limits,
    });
    render(<StudyUsageBanner compact />);
    expect(
      await screen.findByText(/Trial: 40 of 100 questions left · 5 days left/)
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Subscribe for unlimited access" })).toHaveAttribute(
      "href",
      "/checkout?plan=subscribe&tier=pro&interval=monthly&return=%2Fdashboard"
    );
    expect(screen.queryByText(/questions left today/)).toBeNull();
    expect(screen.queryByText(/per session/)).toBeNull();
    expect(screen.queryByText(/Today:/)).toBeNull();
  });

  it("uses 1 day when one day remains", async () => {
    mockUsage({
      plan: "trial",
      usedToday: 0,
      remainingToday: null,
      dailyLimit: null,
      usedTrialTotal: 99,
      remainingTrialTotal: 1,
      trialLimit: 100,
      trialDaysRemaining: 1,
      limits,
    });
    render(<StudyUsageBanner compact />);
    expect(await screen.findByText(/Trial: 1 of 100 questions left · 1 day left/)).toBeTruthy();
    expect(screen.queryByText(/1 days/)).toBeNull();
    expect(screen.queryByText(/1 questions/)).toBeNull();
  });

  it("shows used of 100 in the full view and turns amber at 20 left", async () => {
    mockUsage({
      plan: "trial",
      usedToday: 80,
      remainingToday: null,
      dailyLimit: null,
      usedTrialTotal: 80,
      remainingTrialTotal: 20,
      trialLimit: 100,
      trialDaysRemaining: 2,
      limits,
    });
    const { container } = render(<StudyUsageBanner />);
    expect(await screen.findByText("80/100 used · 2 days left")).toBeTruthy();
    expect(container.querySelector(".border-amber-200")).toBeTruthy();
    expect(screen.queryByText(/questions\/day/)).toBeNull();
    expect(screen.queryByText(/max 15 per session/)).toBeNull();
    expect(screen.queryByText(/short timed drills/)).toBeNull();
    expect(screen.queryByText(/Today:/)).toBeNull();
  });

  it("does not mark 21 remaining as running low", async () => {
    mockUsage({
      plan: "trial",
      usedToday: 0,
      remainingToday: null,
      dailyLimit: null,
      usedTrialTotal: 79,
      remainingTrialTotal: 21,
      trialLimit: 100,
      trialDaysRemaining: 4,
      limits,
    });
    const { container } = render(<StudyUsageBanner />);
    expect(await screen.findByText("79/100 used · 4 days left")).toBeTruthy();
    expect(container.querySelector(".border-amber-200")).toBeNull();
  });

  it("leaves free-plan copy unchanged", async () => {
    mockUsage({
      plan: "free",
      usedToday: 2,
      remainingToday: 3,
      dailyLimit: 10,
      usedTrialTotal: 0,
      remainingTrialTotal: 0,
      trialLimit: 0,
      trialDaysRemaining: null,
      limits: { maxPerSession: 10, maxTimedExamLength: null },
    });
    render(<StudyUsageBanner />);
    expect(await screen.findByText(/Up to 10 questions\/day/)).toBeTruthy();
    expect(screen.getByText(/max\s+10 per session/)).toBeTruthy();
    expect(screen.getByText(/short timed drills only/)).toBeTruthy();
    expect(screen.getByText("Today: 2/10")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Upgrade to Pro" })).toHaveAttribute(
      "href",
      "/pricing?upgrade=subscribe&reason=study_limits"
    );
  });
});

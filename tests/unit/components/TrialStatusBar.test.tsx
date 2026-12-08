import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TrialStatusBar } from "@/components/trial/TrialStatusBar";
import { buildTrialStatusBarModel } from "@/lib/trial/trial-status";

describe("TrialStatusBar", () => {
  it("shows the status line and the upgrade link as separate controls", () => {
    const model = buildTrialStatusBarModel({
      trialEndsAt: new Date("2026-12-12T18:00:00.000Z"),
      usedTrialTotal: 12,
      now: new Date("2026-12-08T18:00:00.000Z"),
    });
    render(<TrialStatusBar model={model} examSlug="nclex" />);

    const status = screen.getByRole("status");
    const message = status.querySelector(".trial-status-bar__message");
    const upgrade = screen.getByRole("link", { name: /upgrade — \$27\.99\/mo/i });

    expect(message?.textContent).toMatch(/days left in your free trial/i);
    expect(message?.textContent).toMatch(/12 of 100/);
    expect(upgrade).toHaveAttribute("href", expect.stringContaining("/checkout?"));
    expect(upgrade.parentElement).toBe(message?.parentElement);
    expect(status).toHaveAttribute("data-trial-status", "");
  });
});
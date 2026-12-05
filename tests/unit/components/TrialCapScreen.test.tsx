import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TrialCapScreen } from "@/components/trial/TrialCapScreen";

describe("TrialCapScreen", () => {
  it("sends the trial cap to monthly Pro checkout and offers a way back", () => {
    render(<TrialCapScreen />);
    expect(screen.getByRole("heading", { name: "You've used your 100 practice questions." })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Continue to checkout" })).toHaveAttribute(
      "href",
      "/checkout?plan=subscribe&tier=pro&interval=monthly&return=%2Fdashboard"
    );
    expect(screen.getByRole("link", { name: "Not now" })).toHaveAttribute("href", "/dashboard");
    const copy = screen.getByText(/Pro is \$27\.99\/month, billed monthly/);
    expect(copy.textContent).toMatch(/Cancel anytime in Settings/);
    expect(copy.textContent).toMatch(/nothing is charged until you complete checkout/);
    expect(document.body.textContent).not.toMatch(/hurry|last chance|ends in|% off|only \d+ left/i);
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PaywallNotice } from "@/components/PaywallNotice";

describe("PaywallNotice", () => {
  it("does not turn a stale verify query into an email confirmation wall", () => {
    render(<PaywallNotice reason="verify" />);

    expect(screen.queryByText(/We sent a link to your email/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/confirm your email/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Subscription required/i)).toBeInTheDocument();
  });
});

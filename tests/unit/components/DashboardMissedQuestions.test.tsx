import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DashboardMissedQuestions } from "@/components/dashboard/DashboardMissedQuestions";

describe("DashboardMissedQuestions", () => {
  it("hides the card when nothing is due", () => {
    const { container } = render(<DashboardMissedQuestions fieldId="nursing" dueCount={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows one Start review button at least 48px tall", () => {
    render(<DashboardMissedQuestions fieldId="pharmacy" dueCount={8} />);
    expect(screen.getByRole("heading", { name: "Missed questions" })).toBeInTheDocument();
    expect(screen.getByText("8 missed questions are due")).toBeInTheDocument();
    expect(
      screen.getByText("Questions you missed come back after 1 day, then 3, then 7. Up to 10 a day.")
    ).toBeInTheDocument();
    const buttons = screen.getAllByRole("link");
    expect(buttons).toHaveLength(1);
    const start = screen.getByRole("link", { name: "Start review" });
    expect(start).toHaveClass("min-h-12");
    expect(start).toHaveClass("w-full");
    expect(start.getAttribute("href")).toContain("style=review_incorrect");
    expect(start.getAttribute("href")).toContain("missedDue=1");
    expect(start.getAttribute("href")).toContain("field=pharmacy");
    expect(start.getAttribute("href")).toContain("count=10");
  });

  it("uses the singular line for one question", () => {
    render(<DashboardMissedQuestions fieldId="pance" dueCount={1} />);
    expect(screen.getByText("1 missed question is due")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { QuestionIssueFooter } from "@/components/study/QuestionIssueFooter";

describe("QuestionIssueFooter", () => {
  it("opens the review standards in a new tab", () => {
    render(<QuestionIssueFooter />);
    const link = screen.getByRole("link", { name: /How questions are reviewed/i });
    expect(link).toHaveAttribute("href", "/how-questions-are-reviewed");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });
});

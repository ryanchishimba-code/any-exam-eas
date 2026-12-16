import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FullExamCatPracticeBand } from "@/components/exam/FullExamCatPracticeBand";
import { PRACTICE_LINE_SMALL_PRINT } from "@/lib/questions/adaptive-ability";
import type { FullExamCatOutcome } from "@/types/full-exam";

const outcome: FullExamCatOutcome = {
  questionNumber: 91,
  ability: 0.4,
  difficulty: "medium",
  correctCount: 80,
  incorrectCount: 11,
  isComplete: true,
  stopReason: "confidence",
  practiceBand: {
    label: "Strong practice band",
    hint: "You answered most items correctly at mixed difficulty.",
  },
};

describe("FullExamCatPracticeBand", () => {
  it("uses the 85–150 length and does not repeat the headline accuracy", () => {
    render(<FullExamCatPracticeBand catOutcome={outcome} />);
    expect(screen.getByText(/91 answered · 85–150/)).toBeInTheDocument();
    expect(screen.getByText("The pattern was stable")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/up to 145/);
    expect(document.body.textContent).not.toMatch(/88%/);
  });

  it("shows the practice line, the stop sentence, and one primary action", () => {
    render(
      <FullExamCatPracticeBand
        catOutcome={{
          ...outcome,
          questionNumber: 92,
          call: "above",
          practiceBand: {
            label: "Above the practice line",
            hint: "Stopped after 92 items. The pattern was stable.",
          },
        }}
        action={{ href: "/question-bank?style=review_incorrect", label: "Review missed questions" }}
      />
    );
    expect(screen.getByRole("heading", { name: "Above the practice line" })).toBeInTheDocument();
    expect(screen.getByText("Stopped after 92 items. The pattern was stable.")).toBeInTheDocument();
    expect(screen.getByText(PRACTICE_LINE_SMALL_PRINT)).toBeInTheDocument();
    const action = screen.getByRole("link", { name: "Review missed questions" });
    expect(action).toHaveAttribute("href", "/question-bank?style=review_incorrect");
    expect(action.className).toMatch(/min-h-12/);
    expect(action.className).toMatch(/w-full/);
    expect(document.body.textContent).not.toMatch(/\d+%/);
    expect(document.body.textContent).not.toMatch(/you will pass|pass prediction|guaranteed/i);
  });
});

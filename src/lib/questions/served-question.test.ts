import { describe, expect, it } from "vitest";
import { createStudySession } from "@/lib/questions/session-engine";
import { servedQuestionToRaw } from "@/lib/questions/served-question";

describe("servedQuestionToRaw", () => {
  it("keeps the stored source so the guideline check can render", () => {
    const raw = servedQuestionToRaw(
      {
        id: "bank-1",
        type: "multiple_choice",
        question: "Which action should the nurse take first?",
        options: ["Sit the client up", "Leave the client flat"],
        correctAnswer: "",
        explanation: "",
        sourceLabel: "Source [1] — OpenStax / LibreTexts",
        sourceUrl: "https://openstax.org/books/nursing",
        citations: [{ title: "Source [1] — OpenStax / LibreTexts", url: "https://openstax.org/books/nursing" }],
        references: ["Source [1] — OpenStax / LibreTexts"],
        bankItemId: "bank-1",
      },
      0,
      { field: "NCLEX", subjectId: "safety", bankItemId: "bank-1" }
    );

    const session = createStudySession({
      questions: [raw],
      field: "NCLEX",
      subjectId: "safety",
      sourceType: "bank",
      shuffleOrder: false,
    });

    expect(session.questions[0]?.sourceLabel).toBe("Source [1] — OpenStax / LibreTexts");
    expect(session.questions[0]?.sourceUrl).toBe("https://openstax.org/books/nursing");
    expect(session.questions[0]?.citations).toEqual([
      { title: "Source [1] — OpenStax / LibreTexts", url: "https://openstax.org/books/nursing" },
    ]);
  });
});

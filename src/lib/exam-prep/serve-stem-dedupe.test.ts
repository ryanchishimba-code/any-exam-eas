import { describe, expect, it } from "vitest";
import type { BankItem } from "@/lib/question-bank";
import { selectDiverseSessionBankItems } from "@/lib/exam-prep/diverse-session-selection";
import {
  conflictsWithServedStems,
  normalizeStemForSimilarity,
  stemsAreNearDuplicates,
} from "@/lib/exam-prep/serve-stem-dedupe";

function item(partial: Partial<BankItem> & Pick<BankItem, "id" | "question">): BankItem {
  return {
    options: ["Assess", "Wait", "Document", "Delegate"],
    correctAnswer: "Assess",
    explanation: "Assess before the other steps in this distinct case.",
    subjectId: "med-surg",
    ...partial,
  };
}

describe("serve-time near-duplicate stems", () => {
  it("treats an age change on the same stem as the same question", () => {
    const left =
      "A 68-year-old client reports crushing chest pain and shortness of breath. Which action should the nurse take first?";
    const right =
      "A 72-year-old client reports crushing chest pain and shortness of breath. Which action should the nurse take first?";
    expect(normalizeStemForSimilarity(left)).toBe(normalizeStemForSimilarity(right));
    expect(stemsAreNearDuplicates(left, right)).toBe(true);
  });

  it("leaves a different clinical question alone", () => {
    expect(
      stemsAreNearDuplicates(
        "Which insulin teaching point is correct for a client new to a basal dose?",
        "Which isolation precaution is required for a client with active tuberculosis?"
      )
    ).toBe(false);
  });

  it("keeps one stem and one cluster out of a practice set", () => {
    const stem =
      "A 68-year-old client reports crushing chest pain and shortness of breath. Which action should the nurse take first?";
    const pool = [
      item({ id: "a", question: stem, vignette: "Room 12. Diaphoretic, clutching the chest." }),
      item({ id: "b", question: stem.replace("68", "74"), vignette: "Room 40. Diaphoretic, clutching the chest." }),
      item({
        id: "c",
        question: "Which finding shows the heparin infusion is therapeutic for this client?",
        clusterId: "heparin-apt",
      }),
      item({
        id: "d",
        question: "Which lab result means the heparin drip should be paused?",
        clusterId: "heparin-apt",
      }),
      item({
        id: "e",
        question: "Which isolation precaution is required for a client with active pulmonary tuberculosis?",
      }),
    ];
    const selected = selectDiverseSessionBankItems(pool, 5, { seed: 3 });
    const questions = selected.map((row) => normalizeStemForSimilarity(row.question));
    expect(new Set(questions).size).toBe(questions.length);
    expect(selected.filter((row) => row.clusterId === "heparin-apt")).toHaveLength(1);
    expect(conflictsWithServedStems(pool[1]!, [pool[0]!])).toBe(true);
  });

  it("does not treat steps of one case as near-duplicates", () => {
    const steps = [1, 2, 3, 4, 5, 6].map((step) =>
      item({
        id: `case-${step}`,
        question: `Which finding matters at step ${step} of this unfolding case?`,
        ngnPayload: { caseGroupId: "case-1", caseStep: step },
      })
    );
    expect(conflictsWithServedStems(steps[1]!, [steps[0]!])).toBe(false);
  });
});

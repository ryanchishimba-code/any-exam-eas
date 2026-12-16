import { describe, expect, it } from "vitest";
import {
  LOGIT_MIN_ATTEMPTS,
  proposeDifficultyLogit,
  proposeDifficultyLogits,
} from "@/lib/exam-prep/difficulty-logit";

describe("proposeDifficultyLogit", () => {
  it("waits for 20 scored attempts and shrinks a thin sample toward zero", () => {
    expect(proposeDifficultyLogit({ correct: 19, answered: 19 })).toBeNull();
    const thin = proposeDifficultyLogit({ correct: 20, answered: 20 });
    const thick = proposeDifficultyLogit({ correct: 200, answered: 200 });
    expect(thin).not.toBeNull();
    expect(thick).not.toBeNull();
    expect(thin!).toBeLessThan(0);
    expect(Math.abs(thin!)).toBeLessThan(Math.abs(thick!));
  });

  it("calls a rarely correct item harder than the practice line", () => {
    const hard = proposeDifficultyLogit({ correct: 2, answered: LOGIT_MIN_ATTEMPTS });
    const easy = proposeDifficultyLogit({ correct: 18, answered: LOGIT_MIN_ATTEMPTS });
    expect(hard!).toBeGreaterThan(0);
    expect(easy!).toBeLessThan(0);
  });

  it("proposes logits without rewriting the 1–5 tag", () => {
    const proposals = proposeDifficultyLogits([
      { id: "ready", correct: 10, answered: 40 },
      { id: "thin", correct: 3, answered: 5 },
    ]);
    expect(proposals.map((row) => row.id)).toEqual(["ready"]);
    expect(proposals[0]).not.toHaveProperty("difficulty");
  });
});

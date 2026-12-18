import { describe, expect, it } from "vitest";
import {
  isVerifiedBankItem,
  preferVerifiedBankItems,
} from "./verified-item";

describe("verified-first ranking", () => {
  it("treats manual correction and guideline references as verified", () => {
    expect(isVerifiedBankItem({ manualCorrection: true })).toBe(true);
    expect(isVerifiedBankItem({ generationMeta: { manualCorrection: true } })).toBe(true);
    expect(
      isVerifiedBankItem({
        references: [{ label: "AHA 2025", citation: "AHA heart failure guideline" }],
      })
    ).toBe(true);
    expect(isVerifiedBankItem({ references: [] })).toBe(false);
    expect(isVerifiedBankItem({})).toBe(false);
  });

  it("keeps unseen items ahead of seen items, then prefers verified rows", () => {
    const ranked = preferVerifiedBankItems(
      [
        { id: "seen-verified", manualCorrection: true },
        { id: "unseen-plain" },
        { id: "unseen-verified", references: [{ citation: "NCSBN 2026" }] },
        { id: "seen-plain" },
      ],
      new Set(["seen-verified", "seen-plain"])
    );
    expect(ranked.map((row) => row.id)).toEqual([
      "unseen-verified",
      "unseen-plain",
      "seen-verified",
      "seen-plain",
    ]);
  });
});

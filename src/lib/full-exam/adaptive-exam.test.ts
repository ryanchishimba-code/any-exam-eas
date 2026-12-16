import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { initCatSession, updateCatSession } from "@/lib/questions/cat-engine";
import { ADAPTIVE_FULL_EXAM_SLUGS, adaptiveExamProfile } from "@/lib/full-exam/adaptive-profile";
import { pickAdaptiveNext, type AdaptiveCandidate } from "@/lib/full-exam/adaptive-pick";
import { NCLEX_CASE_LENGTH, NCLEX_MINIMUM_ITEMS, nclexMinimumThirds } from "@/lib/full-exam/nclex-exam-shape";
import { USMLE_STEPS } from "@/lib/exam-prep/usmle/steps";

function item(partial: Partial<AdaptiveCandidate> & { id: string }): AdaptiveCandidate {
  return {
    difficultyBand: "medium",
    active: true,
    qaPassed: true,
    role: "knowledge",
    ...partial,
  };
}

function caseSet(name: string): AdaptiveCandidate[] {
  return Array.from({ length: NCLEX_CASE_LENGTH }, (_, index) =>
    item({
      id: `${name}-${index + 1}`,
      role: "case",
      setId: name,
      stepIndex: index + 1,
      difficultyBand: "medium",
    })
  );
}

describe("adaptive exam profiles", () => {
  it("gives every supported board a length, a clock, and weights, with the case hook only on NCLEX", () => {
    const profiles = [
      adaptiveExamProfile({ examSlug: "nclex" }),
      adaptiveExamProfile({ examSlug: "naplex" }),
      adaptiveExamProfile({ examSlug: "pance" }),
      adaptiveExamProfile({ examSlug: "aanp-fnp" }),
      adaptiveExamProfile({ examSlug: "npte-pt" }),
      ...USMLE_STEPS.map((step) =>
        adaptiveExamProfile({ examSlug: "usmle", fieldId: step.fieldId })
      ),
    ];
    expect(profiles.every(Boolean)).toBe(true);
    for (const profile of profiles) {
      expect(profile!.minItems).toBeGreaterThan(0);
      expect(profile!.maxItems).toBeGreaterThanOrEqual(profile!.minItems);
      expect(profile!.timeLimitSec).toBeGreaterThan(0);
      expect(Object.values(profile!.weights).reduce((sum, weight) => sum + weight, 0)).toBeGreaterThan(0.9);
    }
    expect(adaptiveExamProfile({ examSlug: "nclex" })!.shape).not.toBeNull();
    expect(adaptiveExamProfile({ examSlug: "naplex" })!.calculationShare).toBeGreaterThan(0);
    expect(adaptiveExamProfile({ examSlug: "pance" })!.shape).toBeNull();
    expect(adaptiveExamProfile({ examSlug: "usmle", fieldId: "usmle-step-3" })!.maxItems).toBe(200);
    expect(adaptiveExamProfile({ examSlug: "usmle", fieldId: "usmle-step-1" })!.maxItems).toBe(280);
    expect(ADAPTIVE_FULL_EXAM_SLUGS).toEqual([
      "nclex",
      "usmle",
      "naplex",
      "pance",
      "aanp-fnp",
      "npte-pt",
    ]);
  });

  it("keeps board names out of the ability math and the picker", () => {
    const ability = readFileSync("src/lib/questions/adaptive-ability.ts", "utf8").toLowerCase();
    const picker = readFileSync("src/lib/full-exam/adaptive-pick.ts", "utf8").toLowerCase();
    for (const source of [ability, picker]) {
      expect(source).not.toMatch(/nclex|naplex|usmle|pance|fnp|npte/);
    }
  });
});

describe("NCLEX live shape", () => {
  const profile = adaptiveExamProfile({ examSlug: "nclex" })!;
  const pool: AdaptiveCandidate[] = [
    ...caseSet("case-a"),
    ...caseSet("case-b"),
    ...caseSet("case-c"),
    ...Array.from({ length: 140 }, (_, index) =>
      item({
        id: `k-${index}`,
        blueprintKey: Object.keys(profile.weights)[index % Object.keys(profile.weights).length],
      })
    ),
    ...Array.from({ length: 12 }, (_, index) => item({ id: `bow-${index}`, role: "bow_tie" })),
    ...Array.from({ length: 12 }, (_, index) => item({ id: `trend-${index}`, role: "trend" })),
  ];

  function deliver(random: () => number, length = 150) {
    const delivered: AdaptiveCandidate[] = [];
    const used = new Set<string>();
    let state = initCatSession();
    for (let index = 0; index < length; index += 1) {
      const next = pickAdaptiveNext({
        state,
        pool,
        used,
        delivered,
        random,
        weights: profile.weights,
        plannedLength: profile.maxItems,
        shape: profile.shape,
        reserved: profile.reserved,
      });
      expect(next).not.toBeNull();
      delivered.push(next!);
      used.add(next!.id);
      const caseOpen = pool.some(
        (candidate) => candidate.setId === next!.setId && candidate.stepIndex === (next!.stepIndex ?? 0) + 1
      );
      state = updateCatSession(state, index % 2 === 0, "medium", {
        minItems: profile.minItems,
        maxItems: profile.maxItems,
        caseOpen: next!.role === "case" && caseOpen,
      });
    }
    return delivered;
  }

  it("places three whole cases, one in each third, and none after item 85", () => {
    const delivered = deliver(() => 0.5);
    const cases = delivered.filter((row) => row.role === "case");
    const setIds = [...new Set(cases.map((row) => row.setId))];
    expect(setIds).toHaveLength(3);
    const thirds = nclexMinimumThirds(NCLEX_MINIMUM_ITEMS);
    setIds.forEach((setId, index) => {
      const positions = delivered.flatMap((row, position) => (row.setId === setId ? [position] : []));
      expect(positions).toHaveLength(NCLEX_CASE_LENGTH);
      expect(positions.every((position) => position < NCLEX_MINIMUM_ITEMS)).toBe(true);
      expect(positions[0]).toBeGreaterThanOrEqual(thirds[index]!.start);
      expect(positions[positions.length - 1]).toBeLessThan(thirds[index]!.end);
      for (let step = 1; step < positions.length; step += 1) {
        expect(positions[step]).toBe(positions[step - 1]! + 1);
      }
    });
    expect(delivered.slice(NCLEX_MINIMUM_ITEMS).some((row) => row.role === "case")).toBe(false);
  });

  it("holds bow-tie and trend items until item 86", () => {
    const delivered = deliver(() => 0.05, 120);
    const early = delivered.slice(0, NCLEX_MINIMUM_ITEMS);
    expect(early.some((row) => row.role === "bow_tie" || row.role === "trend")).toBe(false);
    const later = delivered.slice(NCLEX_MINIMUM_ITEMS);
    expect(later.some((row) => row.role === "bow_tie" || row.role === "trend")).toBe(true);
  });
});

describe("serve gate", () => {
  it("never picks an inactive, failed, or code-hidden item", () => {
    const pool = [
      item({ id: "hidden", codeHidden: true, difficultyBand: "hard" }),
      item({ id: "inactive", active: false, difficultyBand: "hard" }),
      item({ id: "failed", qaPassed: false, difficultyBand: "hard" }),
      item({ id: "ok", difficultyBand: "medium" }),
    ];
    let state = initCatSession();
    for (let index = 0; index < 40; index += 1) state = updateCatSession(state, true, "hard");
    const next = pickAdaptiveNext({
      state,
      pool,
      used: new Set(),
      delivered: [],
      random: () => 0,
      plannedLength: 10,
    });
    expect(next?.id).toBe("ok");
  });
});

describe("blueprint hooks", () => {
  it("prefers the PANCE category that is behind its weight", () => {
    const profile = adaptiveExamProfile({ examSlug: "pance" })!;
    const [light, heavy] = Object.entries(profile.weights).sort((a, b) => a[1] - b[1]);
    const pool = [
      item({ id: "light", blueprintKey: light![0], difficultyBand: "medium" }),
      item({ id: "heavy", blueprintKey: heavy![0], difficultyBand: "medium" }),
    ];
    const delivered = Array.from({ length: 80 }, (_, index) =>
      item({ id: `seen-${index}`, blueprintKey: heavy![0] })
    );
    const next = pickAdaptiveNext({
      state: initCatSession(),
      pool,
      used: new Set(delivered.map((row) => row.id)),
      delivered,
      random: () => 0,
      weights: profile.weights,
      plannedLength: profile.maxItems,
    });
    expect(next?.id).toBe("light");
  });

  it("pulls a NAPLEX calculation when the calc share is behind", () => {
    const profile = adaptiveExamProfile({ examSlug: "naplex" })!;
    const delivered = Array.from({ length: 30 }, (_, index) =>
      item({ id: `seen-${index}`, calculation: false })
    );
    const next = pickAdaptiveNext({
      state: initCatSession(),
      pool: [
        item({ id: "calc", calculation: true, difficultyBand: "hard" }),
        item({ id: "plain", calculation: false, difficultyBand: "medium" }),
      ],
      used: new Set(),
      delivered,
      random: () => 0,
      calculationShare: profile.calculationShare,
      plannedLength: profile.maxItems,
    });
    expect(next?.id).toBe("calc");
  });
});

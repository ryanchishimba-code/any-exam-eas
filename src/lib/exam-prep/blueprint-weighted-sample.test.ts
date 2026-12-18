import { describe, expect, it } from "vitest";
import type { BankItem } from "@/lib/question-bank";
import {
  allocateBlueprintQuotas,
  balanceSittingToBlueprintWeights,
  blueprintWeightsForField,
  sampleByBlueprintWeights,
} from "./blueprint-weighted-sample";

function item(
  id: string,
  extras: Partial<BankItem> = {}
): BankItem {
  return {
    id,
    question: `Question ${id} with enough stem length for sampling.`,
    options: ["A", "B", "C", "D"],
    correctAnswer: "A",
    explanation: "Rationale.",
    ...extras,
  };
}

describe("blueprint-weighted sampling", () => {
  it("loads official weights for every live board field", () => {
    for (const fieldId of [
      "nursing",
      "pharmacy",
      "pance",
      "aanp-fnp",
      "npte-pt",
      "usmle-step-1",
      "usmle-step-2",
      "usmle-step-3",
    ]) {
      const weights = blueprintWeightsForField(fieldId);
      const sum = Object.values(weights).reduce((total, weight) => total + weight, 0);
      expect(sum).toBeGreaterThan(0.9);
    }
    const naplex = blueprintWeightsForField("pharmacy");
    expect(naplex["naplex-area1-foundations"]).toBeCloseTo(0.25, 5);
    expect(naplex["naplex-area3-treatment-planning"]).toBeCloseTo(0.4, 5);
    const npte = blueprintWeightsForField("npte-pt");
    expect((npte.musculoskeletal ?? 0) + (npte["neuromuscular-nervous"] ?? 0)).toBeGreaterThan(0.45);
  });

  it("allocates quotas that sum to the sitting length", () => {
    const quotas = allocateBlueprintQuotas(150, blueprintWeightsForField("aanp-fnp"));
    expect(quotas.reduce((sum, row) => sum + row.target, 0)).toBe(150);
    expect(quotas.find((row) => row.id === "assess")?.target).toBeGreaterThan(
      quotas.find((row) => row.id === "evaluate")?.target ?? 0
    );
  });

  it("samples toward NAPLEX 25/25/40/5/5 weights", () => {
    const pool = [
      ...Array.from({ length: 40 }, (_, index) =>
        item(`f${index}`, { blueprintDomain: "naplex-area1-foundations", subjectId: "pharmacokinetics" })
      ),
      ...Array.from({ length: 40 }, (_, index) =>
        item(`m${index}`, { blueprintDomain: "naplex-area2-therapeutics", subjectId: "patient-counseling" })
      ),
      ...Array.from({ length: 50 }, (_, index) =>
        item(`t${index}`, {
          blueprintDomain: "naplex-area3-treatment-planning",
          subjectId: "cardiovascular-rx",
        })
      ),
      ...Array.from({ length: 10 }, (_, index) =>
        item(`s${index}`, { blueprintDomain: "naplex-area4-safety", subjectId: "pharmacy-law" })
      ),
      ...Array.from({ length: 10 }, (_, index) =>
        item(`g${index}`, { blueprintDomain: "naplex-area5-management", tags: ["formulary"] })
      ),
    ];
    const picked = sampleByBlueprintWeights({ items: pool, limit: 20, fieldId: "pharmacy" });
    expect(picked).toHaveLength(20);
    expect(new Set(picked.map((row) => row.id)).size).toBe(20);
    const treatment = picked.filter((row) => row.blueprintDomain === "naplex-area3-treatment-planning");
    expect(treatment.length).toBeGreaterThanOrEqual(7);
  });

  it("backfills when a domain has fewer rows than its quota", () => {
    const pool = [
      item("msk-1", { subjectId: "musculoskeletal", blueprintDomain: "musculoskeletal" }),
      item("msk-2", { subjectId: "musculoskeletal", blueprintDomain: "musculoskeletal" }),
      ...Array.from({ length: 12 }, (_, index) =>
        item(`neuro-${index}`, {
          subjectId: "neuromuscular-nervous",
          blueprintDomain: "neuromuscular-nervous",
        })
      ),
    ];
    const picked = sampleByBlueprintWeights({ items: pool, limit: 10, fieldId: "npte-pt" });
    expect(picked).toHaveLength(10);
    expect(new Set(picked.map((row) => row.id)).size).toBe(10);
    expect(picked.filter((row) => row.blueprintDomain === "musculoskeletal")).toHaveLength(2);
  });

  it("prefers verified unseen rows inside a domain without dropping length", () => {
    const pool = [
      item("plain", { subjectId: "assess", blueprintDomain: "assess" }),
      item("verified", {
        subjectId: "assess",
        blueprintDomain: "assess",
        manualCorrection: true,
      }),
      item("seen-verified", {
        subjectId: "diagnose",
        blueprintDomain: "diagnose",
        manualCorrection: true,
      }),
    ];
    const picked = sampleByBlueprintWeights({
      items: pool,
      limit: 2,
      fieldId: "aanp-fnp",
      seenIds: new Set(["seen-verified"]),
    });
    expect(picked.map((row) => row.id)).toContain("verified");
    expect(picked[0]?.id).toBe("verified");
  });

  it("rebalances a sitting and leaves a short domain filled from the rest of the pool", () => {
    const seated = [
      item("over-1", { blueprintDomain: "evaluate", subjectId: "evaluate" }),
      item("over-2", { blueprintDomain: "evaluate", subjectId: "evaluate" }),
      item("over-3", { blueprintDomain: "evaluate", subjectId: "evaluate" }),
      item("over-4", { blueprintDomain: "evaluate", subjectId: "evaluate" }),
    ];
    const pool = [
      ...seated,
      item("assess-1", { blueprintDomain: "assess", subjectId: "assess", manualCorrection: true }),
    ];
    const balanced = balanceSittingToBlueprintWeights({
      seated,
      pool,
      limit: 4,
      fieldId: "aanp-fnp",
    });
    expect(balanced).toHaveLength(4);
    expect(balanced.some((row) => row.id === "assess-1")).toBe(true);
    expect(new Set(balanced.map((row) => row.id)).size).toBe(4);
  });
});

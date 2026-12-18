import { describe, expect, it } from "vitest";
import {
  BOARD_SIMULATOR_SPECS,
  USMLE_STEP_SIMULATOR_SPECS,
  isBoardFullQuestionCount,
} from "./board-simulator-specs";
import { EXAM_CATALOG } from "@/lib/edtech/exams";
import { USMLE_STEPS } from "@/lib/exam-prep/usmle/steps";
import { getExamQuestionCountBySlug } from "@/lib/exam/exam-lengths";

describe("board simulator specs", () => {
  it("matches the 2025/2026 official full-exam lengths", () => {
    expect(BOARD_SIMULATOR_SPECS.naplex).toMatchObject({
      simulatedQuestionCount: 225,
      simulatedDurationMin: 360,
    });
    expect(BOARD_SIMULATOR_SPECS.pance).toMatchObject({
      simulatedQuestionCount: 300,
      simulatedDurationMin: 300,
      blockCount: 5,
      itemsPerBlock: 60,
    });
    expect(BOARD_SIMULATOR_SPECS["aanp-fnp"]).toMatchObject({
      simulatedQuestionCount: 150,
      simulatedDurationMin: 180,
    });
    expect(BOARD_SIMULATOR_SPECS["npte-pt"]).toMatchObject({
      simulatedQuestionCount: 225,
      simulatedDurationMin: 300,
      sectionCount: 5,
      itemsPerSection: 45,
    });
  });

  it("keeps catalog and slug counts aligned with the specs", () => {
    for (const slug of ["naplex", "pance", "aanp-fnp", "npte-pt"] as const) {
      expect(EXAM_CATALOG[slug].simulatedQuestionCount).toBe(
        BOARD_SIMULATOR_SPECS[slug].simulatedQuestionCount
      );
      expect(EXAM_CATALOG[slug].simulatedDurationMin).toBe(
        BOARD_SIMULATOR_SPECS[slug].simulatedDurationMin
      );
      expect(getExamQuestionCountBySlug(slug)).toBe(BOARD_SIMULATOR_SPECS[slug].simulatedQuestionCount);
    }
  });

  it("records 2026 USMLE 30-minute block metadata", () => {
    expect(USMLE_STEP_SIMULATOR_SPECS["usmle-step-1"]).toMatchObject({
      simulatedQuestionCount: 280,
      blockCount: 14,
      blockDurationMin: 30,
      examDayDurationMin: 480,
    });
    expect(USMLE_STEP_SIMULATOR_SPECS["usmle-step-2"]).toMatchObject({
      blockCount: 16,
      blockDurationMin: 30,
      examDayDurationMin: 540,
    });
    expect(USMLE_STEP_SIMULATOR_SPECS["usmle-step-3"].day2).toMatchObject({
      blockCount: 9,
      blockDurationMin: 30,
    });
    for (const step of USMLE_STEPS) {
      const spec = USMLE_STEP_SIMULATOR_SPECS[step.fieldId];
      expect(step.simulatedQuestionCount).toBe(spec.simulatedQuestionCount);
      expect(step.simulatedDurationMin).toBe(spec.simulatedDurationMin);
      expect(step.blockCount).toBe(spec.blockCount);
      expect(step.blockDurationMin).toBe(spec.blockDurationMin);
    }
  });

  it("treats legacy AANP and NPTE full lengths as full sittings", () => {
    expect(isBoardFullQuestionCount("aanp-fnp", 150)).toBe(true);
    expect(isBoardFullQuestionCount("aanp-fnp", 135)).toBe(true);
    expect(isBoardFullQuestionCount("npte-pt", 225)).toBe(true);
    expect(isBoardFullQuestionCount("npte-pt", 250)).toBe(true);
    expect(isBoardFullQuestionCount("naplex", 225)).toBe(true);
    expect(isBoardFullQuestionCount("pance", 300)).toBe(true);
  });
});

/**
 * Full-exam simulator specs aligned to the 2025/2026 official board formats.
 * Catalog rows, timed lengths, and adaptive profiles read these values so a
 * board change stays in one place.
 */

export type BoardSimulatorSlug =
  | "nclex"
  | "usmle"
  | "naplex"
  | "pance"
  | "aanp-fnp"
  | "npte-pt";

export type BoardSimulatorSpec = {
  slug: BoardSimulatorSlug;
  simulatedQuestionCount: number;
  simulatedDurationMin: number;
  /** Previous full-length counts that in-flight sessions may still carry. */
  legacyFullQuestionCounts: readonly number[];
  blockCount?: number;
  blockDurationMin?: number;
  itemsPerBlock?: number;
  sectionCount?: number;
  itemsPerSection?: number;
};

export type UsmleStepSimulatorSpec = {
  fieldId: "usmle-step-1" | "usmle-step-2" | "usmle-step-3";
  simulatedQuestionCount: number;
  simulatedDurationMin: number;
  blockCount: number;
  blockDurationMin: number;
  itemsPerBlockMax: number;
  examDayDurationMin: number;
  /** Step 3 Day 2 metadata. Other steps omit this. */
  day2?: {
    blockCount: number;
    blockDurationMin: number;
    itemsPerBlockMax: number;
    examDayDurationMin: number;
    simulatedQuestionCount: number;
  };
};

/** Official 2026 USMLE block structure. Practice forms keep their current lengths. */
export const USMLE_STEP_SIMULATOR_SPECS: Record<
  UsmleStepSimulatorSpec["fieldId"],
  UsmleStepSimulatorSpec
> = {
  "usmle-step-1": {
    fieldId: "usmle-step-1",
    simulatedQuestionCount: 280,
    simulatedDurationMin: 480,
    blockCount: 14,
    blockDurationMin: 30,
    itemsPerBlockMax: 20,
    examDayDurationMin: 480,
  },
  "usmle-step-2": {
    fieldId: "usmle-step-2",
    simulatedQuestionCount: 280,
    simulatedDurationMin: 540,
    blockCount: 16,
    blockDurationMin: 30,
    itemsPerBlockMax: 20,
    examDayDurationMin: 540,
  },
  "usmle-step-3": {
    fieldId: "usmle-step-3",
    simulatedQuestionCount: 200,
    simulatedDurationMin: 300,
    blockCount: 12,
    blockDurationMin: 30,
    itemsPerBlockMax: 20,
    examDayDurationMin: 420,
    day2: {
      blockCount: 9,
      blockDurationMin: 30,
      itemsPerBlockMax: 20,
      examDayDurationMin: 540,
      simulatedQuestionCount: 180,
    },
  },
};

export const BOARD_SIMULATOR_SPECS: Record<BoardSimulatorSlug, BoardSimulatorSpec> = {
  nclex: {
    slug: "nclex",
    simulatedQuestionCount: 85,
    simulatedDurationMin: 300,
    legacyFullQuestionCounts: [],
  },
  usmle: {
    slug: "usmle",
    simulatedQuestionCount: USMLE_STEP_SIMULATOR_SPECS["usmle-step-2"].simulatedQuestionCount,
    simulatedDurationMin: USMLE_STEP_SIMULATOR_SPECS["usmle-step-2"].simulatedDurationMin,
    legacyFullQuestionCounts: [],
    blockCount: USMLE_STEP_SIMULATOR_SPECS["usmle-step-2"].blockCount,
    blockDurationMin: USMLE_STEP_SIMULATOR_SPECS["usmle-step-2"].blockDurationMin,
    itemsPerBlock: USMLE_STEP_SIMULATOR_SPECS["usmle-step-2"].itemsPerBlockMax,
  },
  naplex: {
    slug: "naplex",
    simulatedQuestionCount: 225,
    simulatedDurationMin: 360,
    legacyFullQuestionCounts: [],
  },
  pance: {
    slug: "pance",
    simulatedQuestionCount: 300,
    simulatedDurationMin: 300,
    legacyFullQuestionCounts: [],
    blockCount: 5,
    blockDurationMin: 60,
    itemsPerBlock: 60,
  },
  "aanp-fnp": {
    slug: "aanp-fnp",
    simulatedQuestionCount: 150,
    simulatedDurationMin: 180,
    legacyFullQuestionCounts: [135],
  },
  "npte-pt": {
    slug: "npte-pt",
    simulatedQuestionCount: 225,
    simulatedDurationMin: 300,
    legacyFullQuestionCounts: [250],
    sectionCount: 5,
    itemsPerSection: 45,
  },
};

export function boardSimulatorSpec(slug: string): BoardSimulatorSpec | undefined {
  if (slug in BOARD_SIMULATOR_SPECS) {
    return BOARD_SIMULATOR_SPECS[slug as BoardSimulatorSlug];
  }
  return undefined;
}

export function usmleStepSimulatorSpec(fieldId: string): UsmleStepSimulatorSpec | undefined {
  if (fieldId in USMLE_STEP_SIMULATOR_SPECS) {
    return USMLE_STEP_SIMULATOR_SPECS[fieldId as UsmleStepSimulatorSpec["fieldId"]];
  }
  return undefined;
}

/** True when this count is the current full length or a stored legacy full length. */
export function isBoardFullQuestionCount(slug: string, questionCount: number): boolean {
  const spec = boardSimulatorSpec(slug);
  if (!spec) return false;
  return (
    questionCount === spec.simulatedQuestionCount ||
    spec.legacyFullQuestionCounts.includes(questionCount)
  );
}

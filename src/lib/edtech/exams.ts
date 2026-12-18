import type { ExamDefinition, ExamSlug } from "@/types/edtech";
import { normalizeFieldId } from "@/lib/subjects/field-ids";
import { BOARD_SIMULATOR_SPECS } from "@/lib/exam/board-simulator-specs";
import {
  isUsmleFieldId,
  USMLE_COMBINED_TARGET,
  USMLE_STEPS,
  usmleStepDefinition,
} from "@/lib/exam-prep/usmle/steps";

/** Static reference for supported exams (mirrors `exams` DB table). */
export const EXAM_CATALOG: Record<ExamSlug, ExamDefinition> = {
  nclex: {
    slug: "nclex",
    name: "NCLEX-RN",
    shortName: "NCLEX",
    fieldId: "nursing",
    description: "Clinical judgment, prioritization, and Next-Gen NCLEX formats.",
    accentClass: "from-sky-500/15 to-blue-600/10 border-sky-200/70",
    simulatedDurationMin: BOARD_SIMULATOR_SPECS.nclex.simulatedDurationMin,
    simulatedQuestionCount: BOARD_SIMULATOR_SPECS.nclex.simulatedQuestionCount,
  },
  usmle: {
    slug: "usmle",
    name: "USMLE Step 1 · Step 2 CK · Step 3",
    shortName: "USMLE",
    fieldId: "usmle-step-2",
    description:
      "Step 1, Step 2 CK, and Step 3 are separate banks. A practice set or full exam covers the step you select.",
    accentClass: "from-indigo-500/15 to-violet-600/10 border-indigo-200/70",
    simulatedDurationMin: BOARD_SIMULATOR_SPECS.usmle.simulatedDurationMin,
    simulatedQuestionCount: BOARD_SIMULATOR_SPECS.usmle.simulatedQuestionCount,
  },
  naplex: {
    slug: "naplex",
    name: "NAPLEX",
    shortName: "NAPLEX",
    fieldId: "pharmacy",
    description: "Calculations, patient cases, drug therapy, and safety.",
    accentClass: "from-emerald-500/15 to-teal-600/10 border-emerald-200/70",
    simulatedDurationMin: BOARD_SIMULATOR_SPECS.naplex.simulatedDurationMin,
    simulatedQuestionCount: BOARD_SIMULATOR_SPECS.naplex.simulatedQuestionCount,
  },
  pance: {
    slug: "pance",
    name: "PANCE",
    shortName: "PANCE",
    fieldId: "pance",
    description:
      "NCCPA blueprint clinical vignettes — cardiovascular, pulmonary, GI, MSK, ID, neurology, and more.",
    accentClass: "from-rose-500/15 to-pink-600/10 border-rose-200/70",
    simulatedDurationMin: BOARD_SIMULATOR_SPECS.pance.simulatedDurationMin,
    simulatedQuestionCount: BOARD_SIMULATOR_SPECS.pance.simulatedQuestionCount,
  },
  "aanp-fnp": {
    slug: "aanp-fnp",
    name: "AANP FNP-C",
    shortName: "AANP FNP",
    fieldId: "aanp-fnp",
    description:
      "AANPCB blueprint primary care — Assess, Diagnose, Plan, Evaluate across the lifespan.",
    accentClass: "from-violet-500/15 to-purple-600/10 border-violet-200/70",
    simulatedDurationMin: BOARD_SIMULATOR_SPECS["aanp-fnp"].simulatedDurationMin,
    simulatedQuestionCount: BOARD_SIMULATOR_SPECS["aanp-fnp"].simulatedQuestionCount,
  },
  "npte-pt": {
    slug: "npte-pt",
    name: "NPTE-PT",
    shortName: "NPTE-PT",
    fieldId: "npte-pt",
    description:
      "FSBPT blueprint clinical scenarios — MSK, neuromuscular, cardiopulmonary, modalities, safety, and professional practice.",
    accentClass: "from-cyan-500/15 to-teal-600/10 border-cyan-200/70",
    simulatedDurationMin: BOARD_SIMULATOR_SPECS["npte-pt"].simulatedDurationMin,
    simulatedQuestionCount: BOARD_SIMULATOR_SPECS["npte-pt"].simulatedQuestionCount,
  },
  mpje: {
    slug: "mpje",
    name: "MPJE",
    shortName: "MPJE",
    fieldId: "mpje",
    description:
      "Federal and state pharmacy law — controlled substances, dispensing, licensure, and board rules.",
    accentClass: "from-amber-500/15 to-orange-600/10 border-amber-200/70",
    simulatedDurationMin: 150,
    simulatedQuestionCount: 120,
  },
};

export const EXAM_SLUGS = Object.keys(EXAM_CATALOG) as ExamSlug[];

/**
 * Boards on the public signup picker. MPJE stays in the catalog for in-app
 * law practice, and is not a separate public exam.
 */
export const SIGNUP_EXAM_SLUGS = EXAM_SLUGS.filter((slug) => slug !== "mpje");

export function getExam(slug: string): ExamDefinition | undefined {
  return EXAM_CATALOG[slug as ExamSlug];
}

export function isExamSlug(slug: string): slug is ExamSlug {
  return slug in EXAM_CATALOG;
}

/** Map study field id to full-exam slug (all USMLE steps → usmle). */
export function examSlugFromFieldId(fieldId: string): ExamSlug | null {
  const normalized = normalizeFieldId(fieldId);
  if (isUsmleFieldId(normalized)) return "usmle";
  const entry = Object.values(EXAM_CATALOG).find((e) => e.fieldId === normalized);
  return entry?.slug ?? null;
}

/**
 * All study field ids that belong to an exam. USMLE spans its three step fields;
 * every other exam maps to a single field. Used to scope per-exam analytics.
 */
export function examFieldIds(examSlug: ExamSlug): string[] {
  if (examSlug === "usmle") return USMLE_STEPS.map((s) => s.fieldId);
  return [EXAM_CATALOG[examSlug].fieldId];
}

/**
 * Name of the board the student is actually studying.
 * USMLE uses the saved step. Other boards keep their catalog name.
 */
export function studentFacingExamName(examSlug: ExamSlug, fieldId?: string | null): string {
  if (examSlug === "usmle") {
    const step = fieldId ? usmleStepDefinition(fieldId) : undefined;
    if (step?.name) return step.name;
  }
  return EXAM_CATALOG[examSlug].name;
}

export { USMLE_STEPS, USMLE_COMBINED_TARGET };

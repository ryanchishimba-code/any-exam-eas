import { unstable_cache } from "next/cache";
import { ACTIVE_INVENTORY_CACHE_TAG } from "@/lib/inventory/active-inventory-cache";
import { sqlQuery } from "@/lib/db";
import { ROUTES } from "@/lib/routes";
import { USMLE_FIELD_IDS, USMLE_STEPS, type UsmleFieldId } from "./steps";
import type { UsmleStepLevel } from "./types";
import {
  USMLE_EXAM_TYPE_LABEL,
  USMLE_EXAM_TYPE_TAGLINE,
  type ExamDifficulty,
} from "./exam-option-copy";

export { USMLE_EXAM_TYPE_LABEL, USMLE_EXAM_TYPE_TAGLINE, type ExamDifficulty };

/**
 * USMLE exam (step) selection options with LIVE, accurate question counts.
 *
 * Questions are already separated by `fieldId` (`usmle-step-1/2/3`) and indexed
 * Counts use the student-eligible serve rule (`active`, `qaPassed`, and the
 * structural predicate) so the number shown equals what a learner can practice.
 *
 * Designed to extend to other multi-exam families later (e.g. COMLEX) by adding
 * a sibling builder that maps its field ids to option metadata.
 *
 * Client components must import labels from `exam-option-copy.ts`. This module
 * reads the database.
 */

export type UsmleExamOption = {
  level: UsmleStepLevel;
  /** Canonical exam_type for this option (mirrors `stepLevel`). */
  examType: UsmleStepLevel;
  /** Display token, e.g. "Step 2 CK". */
  examTypeLabel: string;
  /** One-line clinical tagline, e.g. "Clinical Knowledge". */
  tagline: string;
  fieldId: UsmleFieldId;
  name: string;
  shortName: string;
  description: string;
  /** Live count of practiceable questions for this step. */
  questionCount: number;
  /** Recommended full-length simulation duration, in minutes. */
  recommendedDurationMin: number;
  /** Number of questions in a full simulated exam for this step. */
  simulatedQuestionCount: number;
  difficulty: ExamDifficulty;
  /** Where "Start practice" takes the learner (step-scoped question bank). */
  practiceHref: string;
};

export type UsmleExamOptionsPayload = {
  options: UsmleExamOption[];
  updatedAt: string;
  /** True when the live count lookup failed and counts fell back to 0. */
  degraded: boolean;
};

const REVALIDATE_SECONDS = 300;

const STEP_DIFFICULTY: Record<UsmleStepLevel, ExamDifficulty> = {
  step1: "Foundational",
  step2: "Clinical",
  step3: "Advanced",
};

/**
 * Fallback when the active inventory cache is degraded.
 * Same snapshot the cron writes. Legacy Step 3 rows are already excluded there.
 */
async function fetchUsmleServedCounts(): Promise<Record<UsmleStepLevel, number>> {
  const rows = (await sqlQuery(
    `
    SELECT "fieldId", COALESCE(SUM("count"), 0)::int AS count
    FROM "ActiveInventoryCount"
    WHERE "fieldId" = ANY($1::text[])
    GROUP BY "fieldId"
    `,
    [[...USMLE_FIELD_IDS]],
    { timeoutMs: 5_000 }
  )) as Array<{ fieldId: string; count: number }>;

  const counts: Record<UsmleStepLevel, number> = { step1: 0, step2: 0, step3: 0 };
  for (const row of rows) {
    const n = Number(row.count) || 0;
    if (row.fieldId === "usmle-step-1") counts.step1 += n;
    else if (row.fieldId === "usmle-step-3") counts.step3 += n;
    else if (row.fieldId === "usmle-step-2") counts.step2 += n;
  }
  return counts;
}

const getCachedUsmleServedCounts = unstable_cache(
  fetchUsmleServedCounts,
  ["usmle-exam-option-counts-v2"],
  { revalidate: REVALIDATE_SECONDS, tags: [ACTIVE_INVENTORY_CACHE_TAG] }
);

/** Build the USMLE step options, merging static metadata with live counts. */
export async function getUsmleExamOptionsWithCounts(cacheOptions?: {
  dynamic?: boolean;
}): Promise<UsmleExamOptionsPayload> {
  let counts: Record<UsmleStepLevel, number> = { step1: 0, step2: 0, step3: 0 };
  let degraded = false;

  try {
    const { getCachedActiveInventory } = await import("@/lib/marketing/question-bank-counts");
    const inventory = await getCachedActiveInventory(cacheOptions);
    if (!inventory.degraded) {
      counts = {
        step1: inventory.fields["usmle-step-1"]?.active ?? 0,
        step2: inventory.fields["usmle-step-2"]?.active ?? 0,
        step3: inventory.fields["usmle-step-3"]?.active ?? 0,
      };
    } else {
      counts = await getCachedUsmleServedCounts();
    }
  } catch (error) {
    console.error("[usmle/exam-options] count lookup failed:", error);
    degraded = true;
  }

  const options: UsmleExamOption[] = USMLE_STEPS.map((step) => ({
    level: step.level,
    examType: step.level,
    examTypeLabel: USMLE_EXAM_TYPE_LABEL[step.level],
    tagline: USMLE_EXAM_TYPE_TAGLINE[step.level],
    fieldId: step.fieldId,
    name: step.name,
    shortName: step.shortName,
    description: step.description,
    questionCount: counts[step.level] ?? 0,
    recommendedDurationMin: step.simulatedDurationMin,
    simulatedQuestionCount: step.simulatedQuestionCount,
    difficulty: STEP_DIFFICULTY[step.level],
    practiceHref: `${ROUTES.questionBank}?field=${step.fieldId}`,
  }));

  return { options, updatedAt: new Date().toISOString(), degraded };
}

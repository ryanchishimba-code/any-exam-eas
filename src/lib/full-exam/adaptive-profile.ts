/**
 * Full-exam profiles. Length, clock, blueprint weights, and shape hooks live here.
 * The ability estimate never reads this file.
 */

import { EXAM_CATALOG } from "@/lib/edtech/exams";
import { getExamBlueprint } from "@/lib/engine/blueprints";
import { boardExamFromSlug } from "@/lib/exam/exam-lengths";
import { isUsmleFieldId, USMLE_FIELD_IDS, usmleStepDefinition } from "@/lib/exam-prep/usmle/steps";
import {
  CAT_MAX_QUESTIONS,
  CAT_MIN_QUESTIONS,
  NCLEX_CAT_TIME_LIMIT_SEC,
} from "@/lib/questions/cat-engine";
import type { ExamSlug } from "@/types/edtech";
import type { AdaptiveCandidate, AdaptiveRole, AdaptiveShapeContext } from "@/lib/full-exam/adaptive-pick";
import { nclexAbilityReserved, nclexRoleFromStudy, pickNclexShapeItem } from "@/lib/full-exam/nclex-adaptive-shape";

/** NAPLEX calculation format share. Other boards leave this at zero. */
export const NAPLEX_CALCULATION_SHARE = 0.18;

export const ADAPTIVE_FULL_EXAM_SLUGS = [
  "nclex",
  "usmle",
  "naplex",
  "pance",
  "aanp-fnp",
  "npte-pt",
] as const satisfies readonly ExamSlug[];

export type AdaptiveTagSource = {
  type?: string;
  ngnFormat?: string;
  subjectId?: string | null;
  topicCategory?: string | null;
  blueprintDomain?: string | null;
  blueprintTopic?: string | null;
  itemType?: string | null;
  setId?: string;
  stepIndex?: number;
  ngnPayload?: {
    kind?: string;
    setId?: string;
    stepIndex?: number;
    clinicalItemType?: string;
  };
};

export type AdaptiveExamProfile = {
  id: string;
  minItems: number;
  maxItems: number;
  timeLimitSec: number;
  weights: Readonly<Record<string, number>>;
  calculationShare: number;
  shape: ((context: AdaptiveShapeContext<AdaptiveCandidate>) => AdaptiveCandidate | null) | null;
  reserved: (item: AdaptiveCandidate, deliveredCount: number) => boolean;
  tag: (item: AdaptiveTagSource) => {
    role: AdaptiveRole | null;
    calculation: boolean;
    blueprintKey: string | null;
  };
};

function weightsFor(fieldId: string): Record<string, number> {
  const blueprint = getExamBlueprint(fieldId);
  if (!blueprint) return {};
  const weights: Record<string, number> = {};
  for (const category of blueprint.categories) {
    if (category.weight > 0) weights[category.id] = category.weight;
  }
  return weights;
}

function blueprintKey(item: AdaptiveTagSource, weights: Readonly<Record<string, number>>): string | null {
  for (const candidate of [item.blueprintDomain, item.topicCategory, item.subjectId]) {
    const key = candidate?.trim();
    if (key && weights[key] != null) return key;
  }
  return null;
}

function fixedProfile(input: {
  id: string;
  fieldId: string;
  count: number;
  minutes: number;
  calculationShare?: number;
}): AdaptiveExamProfile {
  const weights = weightsFor(input.fieldId);
  const calculationShare = input.calculationShare ?? 0;
  return {
    id: input.id,
    minItems: input.count,
    maxItems: input.count,
    timeLimitSec: input.minutes * 60,
    weights,
    calculationShare,
    shape: null,
    reserved: () => false,
    tag: (item) => ({
      role: null,
      calculation: calculationShare > 0 && naplexCalculationItem(item),
      blueprintKey: blueprintKey(item, weights),
    }),
  };
}

function naplexCalculationItem(item: AdaptiveTagSource): boolean {
  const blob = `${item.subjectId ?? ""} ${item.blueprintTopic ?? ""} ${item.itemType ?? ""} ${item.type ?? ""}`.toLowerCase();
  return blob.includes("calc") || blob.includes("constructed_response");
}

const NCLEX_PROFILE: AdaptiveExamProfile = (() => {
  const weights = weightsFor("nursing");
  return {
    id: "nclex",
    minItems: CAT_MIN_QUESTIONS,
    maxItems: CAT_MAX_QUESTIONS,
    timeLimitSec: NCLEX_CAT_TIME_LIMIT_SEC,
    weights,
    calculationShare: 0,
    shape: pickNclexShapeItem,
    reserved: (item) => nclexAbilityReserved(item),
    tag: (item) => ({
      role: nclexRoleFromStudy(item),
      calculation: false,
      blueprintKey: blueprintKey(item, weights),
    }),
  };
})();

/** Full-exam profile for a supported board. Sprints and unsupported slugs return null. */
export function adaptiveExamProfile(input: {
  examSlug: ExamSlug;
  fieldId?: string | null;
}): AdaptiveExamProfile | null {
  const board = boardExamFromSlug(input.examSlug);
  if (!board) return null;
  if (board === "nclex") return NCLEX_PROFILE;
  if (board === "usmle") {
    const fieldId =
      input.fieldId && isUsmleFieldId(input.fieldId) ? input.fieldId : USMLE_FIELD_IDS[1];
    const step = usmleStepDefinition(fieldId);
    if (!step) return null;
    return fixedProfile({
      id: step.fieldId,
      fieldId: step.fieldId,
      count: step.simulatedQuestionCount,
      minutes: step.simulatedDurationMin,
    });
  }
  const exam = EXAM_CATALOG[input.examSlug];
  return fixedProfile({
    id: board,
    fieldId: exam.fieldId,
    count: exam.simulatedQuestionCount,
    minutes: exam.simulatedDurationMin,
    calculationShare: board === "naplex" ? NAPLEX_CALCULATION_SHARE : 0,
  });
}

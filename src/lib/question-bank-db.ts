import type { Prisma } from "@prisma/client";
import type { BankItem } from "@/lib/question-bank";
import {
  ineligibleServedIds,
  retainStudentEligibleBankItems,
  warmCompleteCaseGroups,
} from "@/lib/exam-prep/student-eligibility";
import { stripNul, stripNulList } from "@/lib/postgres-text";
import { enrichBankItemFromRow } from "@/lib/mpje/parse-bank-options";
import { prisma } from "@/lib/prisma";
import { isMpjeField } from "@/lib/mpje/config";
import {
  sampleMpjeFederalOnlyItems,
  sampleMpjeQuestionBankItems,
} from "@/lib/mpje/sample-bank";
import {
  curatedSampleTarget,
  curatedUsmleWhereClause,
  isUsmleFieldId,
} from "@/lib/question-bank/usmle-curated";
import {
  curatedNaplexWhereClause,
  curatedSampleTarget as naplexCuratedSampleTarget,
  isPharmacyFieldId,
} from "@/lib/question-bank/naplex-curated";
import {
  curatedNclexWhereClause,
  curatedSampleTarget as nclexCuratedSampleTarget,
  isNursingFieldId,
} from "@/lib/question-bank/nclex-curated";
import {
  classifyQuestionFormat,
  emptyFormatCounts,
  type FormatCounts,
} from "@/lib/inventory/question-format";
import {
  curatedPanceWhereClause,
  curatedSampleTarget as panceCuratedSampleTarget,
} from "@/lib/question-bank/pance-curated";
import {
  curatedAanpFnpWhereClause,
  curatedSampleTarget as aanpFnpCuratedSampleTarget,
} from "@/lib/question-bank/aanp-fnp-curated";
import {
  curatedNptePtWhereClause,
  curatedSampleTarget as nptePtCuratedSampleTarget,
} from "@/lib/question-bank/npte-pt-curated";
import { sampleQuestionBankRows } from "@/lib/question-bank/random-sample";
import {
  hasSeenNclexFamilies,
  loadSeenNclexFamilies,
  unseenNclexFamilyWhere,
  unseenStoredFamilyLabelWhere,
  type SeenNclexFamilies,
} from "@/lib/exam-prep/nclex/question-family-history";
import {
  poolHasStoredQuestionFamily,
  takeQuestionsByFamily,
} from "@/lib/exam-prep/nclex/question-family";
import { formatBucketItemTypeWhere } from "@/lib/inventory/question-format";
import {
  activeBlueprintAreaWhere,
  isBlueprintAreaId,
} from "@/lib/inventory/blueprint-domain-pool";
/** Max rows read per sample query (keeps Neon queries bounded). */
export const QUESTION_BANK_SAMPLE_MAX_PULL = 500;

/** Default pool size per subject for adaptive selection. */
export const ADAPTIVE_QUESTION_POOL_PER_SUBJECT = 80;

const FIELD_TOTAL_CACHE_MS = 30_000;
const CURATED_TOTAL_CACHE_MS = 60_000;
const fieldTotalCache = new Map<string, { total: number; at: number }>();
const curatedTotalCache = new Map<string, { total: number; at: number }>();

async function getCachedCuratedTotal(
  cacheKey: string,
  where: ReturnType<typeof activeFieldWhere> & Record<string, unknown>
): Promise<number> {
  const hit = curatedTotalCache.get(cacheKey);
  if (hit && Date.now() - hit.at < CURATED_TOTAL_CACHE_MS) return hit.total;
  const total = await prisma.questionBankItem.count({ where });
  curatedTotalCache.set(cacheKey, { total, at: Date.now() });
  return total;
}

async function getCachedActiveFieldTotal(fieldId: string): Promise<number> {
  const hit = fieldTotalCache.get(fieldId);
  if (hit && Date.now() - hit.at < FIELD_TOTAL_CACHE_MS) return hit.total;
  const total = await prisma.questionBankItem.count({
    where: activeFieldWhere(fieldId),
  });
  fieldTotalCache.set(fieldId, { total, at: Date.now() });
  return total;
}

function curatedFieldSampleTarget(want: number, curatedAvailable: number): number {
  if (curatedAvailable <= 0) return 0;
  return Math.min(curatedAvailable, want);
}

async function sampleCuratedFieldItems(params: {
  fieldId: string;
  want: number;
  curatedWhere: Prisma.QuestionBankItemWhereInput;
  total: number;
  curatedPullMultiplier?: number;
  generalPullMultiplier?: number;
  /** Per-student family filters must not overwrite the shared curated count. */
  skipCuratedCache?: boolean;
}): Promise<BankItem[]> {
  const {
    fieldId,
    want,
    curatedWhere,
    total,
    curatedPullMultiplier = 3,
    generalPullMultiplier = 2,
    skipCuratedCache = false,
  } = params;

  const curatedTotal = skipCuratedCache
    ? await prisma.questionBankItem.count({ where: curatedWhere })
    : await getCachedCuratedTotal(
        `${fieldId}:curated`,
        curatedWhere as ReturnType<typeof activeFieldWhere> & Record<string, unknown>
      );
  const curatedWant = curatedFieldSampleTarget(want, curatedTotal);
  let collected: BankItem[] = [];

  if (curatedWant > 0) {
    const pull = Math.min(
      QUESTION_BANK_SAMPLE_MAX_PULL,
      Math.max(curatedWant * curatedPullMultiplier, curatedWant + 24)
    );
    const rows = await sampleQuestionBankRows({ where: curatedWhere, pull, total: curatedTotal });
    collected = dedupeSamplePool(shuffleBankItems(rows.map(rowToBankItem))).slice(
      0,
      curatedWant
    );
  }

  const remaining = want - collected.length;
  if (remaining > 0) {
    const pullTarget = Math.min(
      QUESTION_BANK_SAMPLE_MAX_PULL,
      Math.max(remaining * generalPullMultiplier, remaining + 24)
    );
    const rows = await sampleQuestionBankRows({ where: activeFieldWhere(fieldId), pull: pullTarget, total });
    collected = dedupeSamplePool([
      ...collected,
      ...shuffleBankItems(rows.map(rowToBankItem)),
    ]).slice(0, want);
  }

  return shuffleBankItems(collected).slice(0, want);
}

const PANCE_FIELD_ID = "pance";
const AANP_FNP_FIELD_ID = "aanp-fnp";
const NPTE_PT_FIELD_ID = "npte-pt";

function isPanceFieldId(fieldId: string): boolean {
  return fieldId === PANCE_FIELD_ID;
}

function isAanpFnpFieldId(fieldId: string): boolean {
  return fieldId === AANP_FNP_FIELD_ID;
}

function isNptePtFieldId(fieldId: string): boolean {
  return fieldId === NPTE_PT_FIELD_ID;
}

function rowToBankItem(row: {
  id: string;
  subjectId: string;
  stateCode?: string | null;
  difficulty?: number | null;
  topicCategory?: string | null;
  blueprintDomain?: string | null;
  itemType?: string | null;
  scenario?: string | null;
  question: string;
  options: string;
  correctAnswer: string;
  explanation: string;
  solutionSteps: string | null;
  tags: string | null;
  references?: unknown;
  source?: string | null;
  taskCategory?: string | null;
  blueprintTopic?: string | null;
  reviewStatus?: string | null;
  generationVersion?: string | null;
  generationMeta?: unknown;
  reviewFlag?: boolean | null;
  qualityScore?: number | null;
  clusterId?: string | null;
  keepRecommendation?: boolean | null;
  curationMeta?: unknown;
  qaPassed?: boolean | null;
  active?: boolean | null;
  manualCorrection?: boolean | null;
}): BankItem {
  const item = enrichBankItemFromRow(row);
  if (typeof row.qaPassed === "boolean") item.qaPassed = row.qaPassed;
  if (typeof row.manualCorrection === "boolean") item.manualCorrection = row.manualCorrection;
  if (typeof row.active === "boolean") item.active = row.active;
  if (typeof row.reviewFlag === "boolean") item.reviewFlag = row.reviewFlag;
  if (typeof row.qualityScore === "number") item.qualityScore = row.qualityScore;
  if (typeof row.clusterId === "string" && row.clusterId.trim()) {
    item.clusterId = row.clusterId.trim();
  }
  if (typeof row.keepRecommendation === "boolean") item.keepRecommendation = row.keepRecommendation;
  if (row.curationMeta && typeof row.curationMeta === "object" && !Array.isArray(row.curationMeta)) {
    item.curationMeta = row.curationMeta as Record<string, unknown>;
  }
  return item;
}

/** Constructed pharmacy calculations for the sitting reserve. Read-only. */
export async function samplePharmacyCalculationItems(count: number): Promise<BankItem[]> {
  const pull = Math.min(QUESTION_BANK_SAMPLE_MAX_PULL, Math.max(count, 8));
  let blocked: string[] = [];
  try {
    blocked = await ineligibleServedIds("pharmacy");
  } catch (error) {
    console.warn(
      "[sample] pharmacy eligibility list unavailable",
      error instanceof Error ? error.message : error
    );
  }
  const rows = await sampleQuestionBankRows({
    where: {
      fieldId: "pharmacy",
      active: true,
      qaPassed: true,
      itemType: { in: ["constructed_response", "calculation", "short_answer"] },
      ...(blocked.length > 0 ? { id: { notIn: blocked } } : {}),
    },
    pull,
  });
  return retainStudentEligibleBankItems(rows.map((row) => rowToBankItem(row)));
}

export function shuffleBankItems<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** One item per normalized stem (first occurrence wins). */
export function dedupeBankItemsByStem(items: BankItem[]): BankItem[] {
  const seen = new Map<string, BankItem>();
  for (const item of items) {
    const key = item.question.trim().toLowerCase();
    if (!seen.has(key)) seen.set(key, item);
  }
  return [...seen.values()];
}

/** Stable dedupe key — prefer bank row id (NGN sets often share a generic stem). */
export function bankItemDedupeKey(item: BankItem): string {
  return (
    item.id?.trim() ||
    `${item.subjectId ?? ""}:${item.question.trim().toLowerCase()}`
  );
}

/** One row per bank id — used when sampling sessions (NGN items often share a stem). */
export function dedupeBankItemsById(items: BankItem[]): BankItem[] {
  const seen = new Map<string, BankItem>();
  for (const item of items) {
    const key = bankItemDedupeKey(item);
    if (!seen.has(key)) seen.set(key, item);
  }
  return [...seen.values()];
}

function dedupeSamplePool(items: BankItem[]): BankItem[] {
  return retainStudentEligibleBankItems(dedupeBankItemsById(items));
}

/**
 * Step-separation guard. Step 3 items can share the `usmle-step-2` field (legacy
 * full-exam inserter), so the Step 2 CK bank must exclude `stepLevel="step3"`.
 * Expressed via `AND` (not `OR`/`NOT`) so it never collides when merged with the
 * curated USMLE where-clause, and null-safe so untagged Step 2 rows still serve.
 */
function usmleStepSeparationWhere(fieldId: string) {
  if (fieldId === "usmle-step-2") {
    return { AND: [{ OR: [{ stepLevel: null }, { stepLevel: { not: "step3" } }] }] };
  }
  return {};
}

function activeSubjectWhere(
  fieldId: string,
  subjectId: string,
  taskCategory?: string | null,
  blueprintTopics?: string[],
  itemType?: string | null
) {
  const topics = blueprintTopics ? stripNulList(blueprintTopics) : [];
  const task = taskCategory ? stripNul(taskCategory).trim() : "";
  const type = itemType ? stripNul(itemType).trim() : "";
  return {
    fieldId: stripNul(fieldId),
    subjectId: stripNul(subjectId),
    active: true as const,
    qaPassed: true as const,
    ...(task ? { taskCategory: task } : {}),
    ...(topics.length ? { blueprintTopic: { in: topics } } : {}),
    ...(type ? { itemType: type } : {}),
    ...usmleStepSeparationWhere(stripNul(fieldId)),
  };
}

function activeFieldWhere(fieldId: string, taskCategory?: string | null) {
  const task = taskCategory ? stripNul(taskCategory).trim() : "";
  const field = stripNul(fieldId);
  return {
    fieldId: field,
    active: true as const,
    qaPassed: true as const,
    ...(task ? { taskCategory: task } : {}),
    ...usmleStepSeparationWhere(field),
  };
}

/** No in-memory fallback — only qaPassed DB rows are served. */
function staticSeedFallback(
  _fieldId: string,
  _subjectId: string,
  _count: number,
  _stateCode?: string
): BankItem[] {
  return [];
}

/** Seed only when a bank is empty — never on every sample/count request. */
async function ensureBankAvailable(fieldId: string, subjectId?: string): Promise<void> {
  // Never seed or generate on read paths — cron sync-question-bank owns top-ups.
  // Inline writes during GET/POST sampling caused multi-second timeouts on cold Neon.
  void fieldId;
  void subjectId;
  await warmCompleteCaseGroups();
}

/**
 * Random sample from a subject bank (deduped by stem).
 * Uses a random DB window + shuffle instead of always returning the first N rows.
 */
export async function sampleQuestionBankItems(params: {
  fieldId: string;
  subjectId: string;
  count: number;
  /** MPJE: two-letter state code — prioritizes state + federal pool. */
  stateCode?: string;
  /** Extra rows to pull before dedupe (default 2× count, min count + 20). */
  poolMultiplier?: number;
  /** PANCE: optional NCCPA task-area filter. */
  taskCategory?: string | null;
  /** NCLEX: restrict to granular 2026 blueprint topic slugs. */
  blueprintTopics?: string[];
  /** NAPLEX calc sessions: prefer constructed_response rows. */
  itemType?: string | null;
  /**
   * Answered families. Nursing excludes labels and answered ids.
   * Pharmacy excludes stored family labels when the student has some.
   */
  seenFamilies?: SeenNclexFamilies;
}): Promise<BankItem[]> {
  await ensureBankAvailable(params.fieldId, params.subjectId);

  if (params.subjectId === "__mixed__" && params.taskCategory && isPanceFieldId(params.fieldId)) {
    return sampleQuestionBankItemsForField({
      fieldId: params.fieldId,
      count: params.count,
      taskCategory: params.taskCategory,
    });
  }

  if (isMpjeField(params.fieldId)) {
    if (params.stateCode) {
      const { items } = await sampleMpjeQuestionBankItems({
        subjectId: params.subjectId,
        stateCode: params.stateCode,
        count: params.count,
      });
      if (items.length > 0) return items;
      return staticSeedFallback(
        params.fieldId,
        params.subjectId,
        params.count,
        params.stateCode
      );
    }
    const { items } = await sampleMpjeFederalOnlyItems({
      subjectId: params.subjectId,
      count: params.count,
    });
    if (items.length > 0) return items;
    return staticSeedFallback(params.fieldId, params.subjectId, params.count);
  }

  const want = Math.max(1, params.count);
  const where = activeSubjectWhere(
    params.fieldId,
    params.subjectId,
    params.taskCategory,
    params.blueprintTopics,
    params.itemType
  );
  const total = await prisma.questionBankItem.count({ where });

  if (total === 0 && params.taskCategory && isPanceFieldId(params.fieldId)) {
    return samplePanceSubjectItems(
      params.fieldId,
      params.subjectId,
      want,
      activeSubjectWhere(params.fieldId, params.subjectId),
      await prisma.questionBankItem.count({
        where: activeSubjectWhere(params.fieldId, params.subjectId),
      }),
      null
    );
  }

  if (total === 0) {
    return staticSeedFallback(params.fieldId, params.subjectId, want);
  }

  if (isUsmleFieldId(params.fieldId)) {
    return sampleUsmleSubjectItems(params.fieldId, params.subjectId, want, where, total);
  }

  if (isPharmacyFieldId(params.fieldId)) {
    return sampleNaplexSubjectItems(
      params.fieldId,
      params.subjectId,
      want,
      where,
      total,
      params.seenFamilies
    );
  }

  if (isNursingFieldId(params.fieldId)) {
    return sampleNclexSubjectItems(
      params.fieldId,
      params.subjectId,
      want,
      where,
      total,
      params.seenFamilies
    );
  }

  if (isPanceFieldId(params.fieldId)) {
    return samplePanceSubjectItems(
      params.fieldId,
      params.subjectId,
      want,
      where,
      total,
      params.taskCategory ?? null
    );
  }

  if (isAanpFnpFieldId(params.fieldId)) {
    return sampleAanpFnpSubjectItems(params.fieldId, params.subjectId, want, where, total);
  }

  if (isNptePtFieldId(params.fieldId)) {
    return sampleNptePtSubjectItems(params.fieldId, params.subjectId, want, where, total);
  }

  return sampleSubjectItemsRandom(want, where, total, params.poolMultiplier);
}

async function sampleCuratedSubjectRows(
  curatedWhere: Prisma.QuestionBankItemWhereInput,
  curatedTotal: number,
  curatedWant: number
): Promise<BankItem[]> {
  if (curatedWant <= 0 || curatedTotal <= 0) return [];
  const pull = Math.min(
    QUESTION_BANK_SAMPLE_MAX_PULL,
    Math.max(curatedWant * 4, curatedWant + 20)
  );
  const rows = await sampleQuestionBankRows({
    where: curatedWhere,
    pull,
    total: curatedTotal,
  });
  return dedupeSamplePool(shuffleBankItems(rows.map(rowToBankItem))).slice(0, curatedWant);
}

async function samplePanceSubjectItems(
  fieldId: string,
  subjectId: string,
  want: number,
  baseWhere: ReturnType<typeof activeSubjectWhere>,
  total: number,
  taskCategory: string | null
): Promise<BankItem[]> {
  const curatedWhere = { ...baseWhere, ...curatedPanceWhereClause() };
  const curatedTotal = await prisma.questionBankItem.count({ where: curatedWhere });
  const curatedWant = panceCuratedSampleTarget(want, curatedTotal);

  let collected: BankItem[] = [];

  if (curatedWant > 0) {
    collected = await sampleCuratedSubjectRows(curatedWhere, curatedTotal, curatedWant);
  }

  const remaining = want - collected.length;
  if (remaining > 0) {
    const general = await sampleSubjectItemsRandom(remaining, baseWhere, total, 2);
    collected = dedupeSamplePool([...collected, ...general]);
  }

  if (collected.length < want && taskCategory) {
    const unfilteredWhere = activeSubjectWhere(fieldId, subjectId);
    const fallbackTotal = await prisma.questionBankItem.count({ where: unfilteredWhere });
    if (fallbackTotal > 0) {
      const fallback = await sampleSubjectItemsRandom(
        want - collected.length,
        unfilteredWhere,
        fallbackTotal,
        2
      );
      collected = dedupeSamplePool([...collected, ...fallback]);
    }
  }

  if (collected.length === 0) {
    return staticSeedFallback(fieldId, subjectId, want);
  }

  return shuffleBankItems(collected).slice(0, want);
}

async function sampleAanpFnpSubjectItems(
  fieldId: string,
  subjectId: string,
  want: number,
  baseWhere: ReturnType<typeof activeSubjectWhere>,
  total: number
): Promise<BankItem[]> {
  const curatedWhere = { ...baseWhere, ...curatedAanpFnpWhereClause() };
  const curatedTotal = await prisma.questionBankItem.count({ where: curatedWhere });
  const curatedWant = aanpFnpCuratedSampleTarget(want, curatedTotal);

  let collected: BankItem[] = [];

  if (curatedWant > 0) {
    collected = await sampleCuratedSubjectRows(curatedWhere, curatedTotal, curatedWant);
  }

  const remaining = want - collected.length;
  if (remaining > 0) {
    const general = await sampleSubjectItemsRandom(remaining, baseWhere, total, 2);
    collected = dedupeSamplePool([...collected, ...general]);
  }

  if (collected.length === 0) {
    return staticSeedFallback(fieldId, subjectId, want);
  }

  return shuffleBankItems(collected).slice(0, want);
}

async function sampleNptePtSubjectItems(
  fieldId: string,
  subjectId: string,
  want: number,
  baseWhere: ReturnType<typeof activeSubjectWhere>,
  total: number
): Promise<BankItem[]> {
  const curatedWhere = { ...baseWhere, ...curatedNptePtWhereClause() };
  const curatedTotal = await prisma.questionBankItem.count({ where: curatedWhere });
  const curatedWant = nptePtCuratedSampleTarget(want, curatedTotal);

  let collected: BankItem[] = [];

  if (curatedWant > 0) {
    collected = await sampleCuratedSubjectRows(curatedWhere, curatedTotal, curatedWant);
  }

  const remaining = want - collected.length;
  if (remaining > 0) {
    const general = await sampleSubjectItemsRandom(remaining, baseWhere, total, 2);
    collected = dedupeSamplePool([...collected, ...general]);
  }

  if (collected.length === 0) {
    return staticSeedFallback(fieldId, subjectId, want);
  }

  return shuffleBankItems(collected).slice(0, want);
}

async function sampleNaplexSubjectItems(
  fieldId: string,
  subjectId: string,
  want: number,
  baseWhere: Prisma.QuestionBankItemWhereInput,
  total: number,
  seenFamilies?: SeenNclexFamilies
): Promise<BankItem[]> {
  const familyWhere = unseenStoredFamilyLabelWhere(seenFamilies);
  if (familyWhere) {
    const filteredWhere = { AND: [baseWhere, familyWhere] };
    const filteredTotal = await prisma.questionBankItem.count({ where: filteredWhere });
    if (filteredTotal > 0) {
      const unseen = await sampleNaplexSubjectItems(
        fieldId,
        subjectId,
        want,
        filteredWhere,
        filteredTotal
      );
      if (unseen.length >= want) return unseen.slice(0, want);
      const more = await sampleNaplexSubjectItems(
        fieldId,
        subjectId,
        want - unseen.length,
        baseWhere,
        total
      );
      return dedupeSamplePool([...unseen, ...more]).slice(0, want);
    }
  }

  const curatedWhere = { ...baseWhere, ...curatedNaplexWhereClause() };
  const curatedTotal = await prisma.questionBankItem.count({ where: curatedWhere });
  const curatedWant = naplexCuratedSampleTarget(want, curatedTotal);

  let collected: BankItem[] = [];

  if (curatedWant > 0) {
    collected = await sampleCuratedSubjectRows(curatedWhere, curatedTotal, curatedWant);
  }

  const remaining = want - collected.length;
  if (remaining > 0) {
    const general = await sampleSubjectItemsRandom(remaining, baseWhere, total, 2);
    collected = dedupeSamplePool([...collected, ...general]);
  }

  if (collected.length === 0) {
    return staticSeedFallback(fieldId, subjectId, want);
  }

  return shuffleBankItems(collected).slice(0, want);
}

async function sampleNclexSubjectItems(
  fieldId: string,
  subjectId: string,
  want: number,
  baseWhere: Prisma.QuestionBankItemWhereInput,
  total: number,
  seenFamilies?: SeenNclexFamilies
): Promise<BankItem[]> {
  if (hasSeenNclexFamilies(seenFamilies)) {
    const filteredWhere = { AND: [baseWhere, unseenNclexFamilyWhere(seenFamilies)] };
    const filteredTotal = await prisma.questionBankItem.count({ where: filteredWhere });
    if (filteredTotal > 0) {
      const unseen = await sampleNclexSubjectItems(
        fieldId,
        subjectId,
        want,
        filteredWhere,
        filteredTotal
      );
      if (unseen.length >= want) return unseen.slice(0, want);
      const more = await sampleNclexSubjectItems(
        fieldId,
        subjectId,
        want - unseen.length,
        baseWhere,
        total
      );
      return dedupeSamplePool([...unseen, ...more]).slice(0, want);
    }
  }

  const curatedWhere = { ...baseWhere, ...curatedNclexWhereClause() };
  const curatedTotal = await prisma.questionBankItem.count({ where: curatedWhere });
  const curatedWant = nclexCuratedSampleTarget(want, curatedTotal);

  let collected: BankItem[] = [];

  if (curatedWant > 0) {
    const pull = Math.min(
      QUESTION_BANK_SAMPLE_MAX_PULL,
      Math.max(curatedWant * 4, curatedWant + 20)
    );
    const curatedRows = await sampleQuestionBankRows({
      where: curatedWhere,
      pull,
      total: curatedTotal,
    });
    collected = dedupeSamplePool(shuffleBankItems(curatedRows.map(rowToBankItem))).slice(
      0,
      curatedWant
    );
  }

  const remaining = want - collected.length;
  if (remaining > 0) {
    const general = await sampleSubjectItemsRandom(remaining, baseWhere, total, 4);
    collected = dedupeSamplePool([...collected, ...general]);
  }

  if (collected.length === 0) {
    return staticSeedFallback(fieldId, subjectId, want);
  }

  return shuffleBankItems(collected).slice(0, want);
}

async function sampleSubjectItemsRandom(
  want: number,
  where: Prisma.QuestionBankItemWhereInput,
  total: number,
  poolMultiplier?: number
): Promise<BankItem[]> {
  const multiplier = poolMultiplier ?? 2;
  const pullTarget = Math.min(
    QUESTION_BANK_SAMPLE_MAX_PULL,
    Math.max(want * multiplier, want + 20)
  );

  if (total <= want) {
    const rows = await prisma.questionBankItem.findMany({ where });
    return dedupeSamplePool(shuffleBankItems(rows.map(rowToBankItem))).slice(0, want);
  }

  const rows = await sampleQuestionBankRows({ where, pull: pullTarget, total });
  return shuffleBankItems(dedupeSamplePool(rows.map(rowToBankItem))).slice(0, want);
}

async function sampleUsmleSubjectItems(
  fieldId: string,
  subjectId: string,
  want: number,
  baseWhere: ReturnType<typeof activeSubjectWhere>,
  total: number
): Promise<BankItem[]> {
  const curatedWhere = { ...baseWhere, ...curatedUsmleWhereClause() };
  const curatedTotal = await prisma.questionBankItem.count({ where: curatedWhere });
  const curatedWant = curatedSampleTarget(want, curatedTotal);

  let collected: BankItem[] = [];

  if (curatedWant > 0) {
    collected = await sampleCuratedSubjectRows(curatedWhere, curatedTotal, curatedWant);
  }

  const remaining = want - collected.length;
  if (remaining > 0) {
    const general = await sampleSubjectItemsRandom(remaining, baseWhere, total, 2);
    collected = dedupeSamplePool([...collected, ...general]);
  }

  if (collected.length === 0) {
    return staticSeedFallback(fieldId, subjectId, want);
  }

  return shuffleBankItems(collected).slice(0, want);
}

/** Load entire subject bank (use sparingly — prefer sampleQuestionBankItems). */
export async function fetchQuestionBankItems(params: {
  fieldId: string;
  subjectId: string;
}): Promise<BankItem[]> {
  await ensureBankAvailable(params.fieldId, params.subjectId);

  const rows = await prisma.questionBankItem.findMany({
    where: activeSubjectWhere(params.fieldId, params.subjectId),
  });

  return retainStudentEligibleBankItems(rows.map(rowToBankItem));
}

export async function countActiveQuestions(fieldId?: string) {
  const { sqlQuery } = await import("@/lib/db");
  // The sync cron already applied the serve gate. Summing that snapshot is a
  // few milliseconds. Counting QuestionBankItem here parses option JSON for
  // every served row and is what timed out practice sessions.
  const field = fieldId == null ? null : stripNul(fieldId);
  const rows = (await sqlQuery(
    `
    SELECT COALESCE(SUM("count"), 0)::int AS count
    FROM "ActiveInventoryCount"
    WHERE ($1::text IS NULL OR "fieldId" = $1)
    `,
    [field],
    { timeoutMs: 5_000 }
  )) as Array<{ count: number }>;
  return Number(rows[0]?.count ?? 0);
}

/**
 * Count of serve-ready questions for a single (field, subject).
 *
 * Reads the snapshot the sync cron writes with the same serve gate as
 * practice (`active`, `qaPassed`, student eligibility, Step 2 / Step 3 split).
 * Displayed topic count stays aligned with that pool without scanning the bank.
 */
export async function countActiveSubjectQuestions(
  fieldId: string,
  subjectId: string
): Promise<number> {
  const { sqlQuery } = await import("@/lib/db");
  const rows = (await sqlQuery(
    `
    SELECT COALESCE(SUM("count"), 0)::int AS count
    FROM "ActiveInventoryCount"
    WHERE "fieldId" = $1
      AND "subjectId" = $2
    `,
    [stripNul(fieldId), stripNul(subjectId)],
    { timeoutMs: 5_000 }
  )) as Array<{ count: number }>;
  return Number(rows[0]?.count ?? 0);
}

/**
 * Serve-ready question counts for every subject in a field, in one query.
 *
 * Sums `ActiveInventoryCount`. The cron refresh is the only path that scans
 * `QuestionBankItem` with the eligibility predicate.
 */
export async function getSubjectServedCounts(
  fieldId: string
): Promise<Record<string, number>> {
  const { sqlQuery } = await import("@/lib/db");

  type CountRow = { subjectId: string; count: number };

  const rows = (await sqlQuery(
    `
    SELECT "subjectId", COALESCE(SUM("count"), 0)::int AS count
    FROM "ActiveInventoryCount"
    WHERE "fieldId" = $1
      AND "subjectId" <> ''
    GROUP BY "subjectId"
    `,
    [stripNul(fieldId)],
    { timeoutMs: 5_000 }
  )) as CountRow[];

  const counts: Record<string, number> = {};
  for (const row of rows) {
    counts[row.subjectId] = Number(row.count) || 0;
  }
  return counts;
}

/**
 * Topic picker / API path — Neon HTTP with fixed 3-attempt backoff
 * (500ms → 1000ms → 2000ms).
 */
export async function getSubjectServedCountsWithRetry(
  fieldId: string
): Promise<Record<string, number>> {
  const { withDbRetry } = await import("@/lib/db");
  return withDbRetry(
    () => getSubjectServedCounts(fieldId),
    "subject-served-counts"
  );
}

/**
 * Random sample across all subjects in a field (for timed exam simulations).
 */
export async function sampleQuestionBankItemsForField(params: {
  fieldId: string;
  count: number;
  stateCode?: string;
  /** Skip seed/count probe on repeat pulls within the same request. */
  skipEnsure?: boolean;
  /** PANCE: optional NCCPA task-area filter. */
  taskCategory?: string | null;
  /**
   * Answered families. Nursing excludes those labels and answered ids.
   * Other boards exclude only stored family labels.
   */
  seenFamilies?: SeenNclexFamilies;
}): Promise<BankItem[]> {
  if (!params.skipEnsure) {
    await ensureBankAvailable(params.fieldId);
  }

  if (isMpjeField(params.fieldId)) {
    if (params.stateCode) {
      const { items } = await sampleMpjeQuestionBankItems({
        stateCode: params.stateCode,
        count: params.count,
      });
      if (items.length > 0) return items;
    } else {
      const { items } = await sampleMpjeFederalOnlyItems({ count: params.count });
      if (items.length > 0) return items;
    }
  }

  const want = Math.max(1, params.count);
  const where = activeFieldWhere(params.fieldId, params.taskCategory);
  const total = params.skipEnsure
    ? (fieldTotalCache.get(params.fieldId)?.total ??
      (await getCachedActiveFieldTotal(params.fieldId)))
    : await getCachedActiveFieldTotal(params.fieldId);

  if (total === 0) {
    return [];
  }

  if (isNursingFieldId(params.fieldId)) {
    const curatedWhere = { ...where, ...curatedNclexWhereClause() };
    const seenFamilies = params.seenFamilies;
    if (hasSeenNclexFamilies(seenFamilies)) {
      return sampleCuratedFieldItems({
        fieldId: params.fieldId,
        want,
        curatedWhere: { AND: [curatedWhere, unseenNclexFamilyWhere(seenFamilies)] },
        total,
        curatedPullMultiplier: 2.5,
        generalPullMultiplier: 2,
        skipCuratedCache: true,
      });
    }
    return sampleCuratedFieldItems({
      fieldId: params.fieldId,
      want,
      curatedWhere,
      total,
      curatedPullMultiplier: 2.5,
      generalPullMultiplier: 2,
    });
  }

  if (isUsmleFieldId(params.fieldId)) {
    return sampleCuratedFieldItems({
      fieldId: params.fieldId,
      want,
      curatedWhere: { ...where, ...curatedUsmleWhereClause() },
      total,
      curatedPullMultiplier: 2.5,
      generalPullMultiplier: 2,
    });
  }

  if (isPharmacyFieldId(params.fieldId)) {
    const familyWhere = unseenStoredFamilyLabelWhere(params.seenFamilies);
    if (familyWhere) {
      return sampleCuratedFieldItems({
        fieldId: params.fieldId,
        want,
        curatedWhere: { AND: [{ ...where, ...curatedNaplexWhereClause() }, familyWhere] },
        total,
        curatedPullMultiplier: 2.5,
        generalPullMultiplier: 2,
        skipCuratedCache: true,
      });
    }
    return sampleCuratedFieldItems({
      fieldId: params.fieldId,
      want,
      curatedWhere: { ...where, ...curatedNaplexWhereClause() },
      total,
      curatedPullMultiplier: 2.5,
      generalPullMultiplier: 2,
    });
  }

  if (isPanceFieldId(params.fieldId)) {
    return sampleCuratedFieldItems({
      fieldId: params.fieldId,
      want,
      curatedWhere: { ...where, ...curatedPanceWhereClause() },
      total,
      curatedPullMultiplier: 3,
      generalPullMultiplier: 2,
    });
  }

  if (isAanpFnpFieldId(params.fieldId)) {
    return sampleCuratedFieldItems({
      fieldId: params.fieldId,
      want,
      curatedWhere: { ...where, ...curatedAanpFnpWhereClause() },
      total,
      curatedPullMultiplier: 2.5,
      generalPullMultiplier: 2,
    });
  }

  if (isNptePtFieldId(params.fieldId)) {
    return sampleCuratedFieldItems({
      fieldId: params.fieldId,
      want,
      curatedWhere: { ...where, ...curatedNptePtWhereClause() },
      total,
      curatedPullMultiplier: 3,
      generalPullMultiplier: 2,
    });
  }

  const pullTarget = Math.min(
    QUESTION_BANK_SAMPLE_MAX_PULL,
    Math.max(want * 2, want + 40)
  );

  if (total <= want) {
    const rows = await prisma.questionBankItem.findMany({ where });
    return dedupeSamplePool(shuffleBankItems(rows.map(rowToBankItem))).slice(0, want);
  }

  const rows = await sampleQuestionBankRows({ where, pull: pullTarget, total });
  return shuffleBankItems(dedupeSamplePool(rows.map(rowToBankItem))).slice(0, want);
}

/**
 * Unseen families first. Null when the student has no answered history, when
 * a non-nursing board has no stored family labels, or when every family in
 * `where` is already answered (the caller then keeps its normal sample).
 * Nursing also skips answered ids. Other boards skip only family labels.
 */
async function samplePreferringUnseenNclexFamilies(params: {
  fieldId: string;
  where: Prisma.QuestionBankItemWhereInput;
  want: number;
  seenFamilies?: SeenNclexFamilies;
  pullMultiplier?: number;
}): Promise<BankItem[] | null> {
  if (!hasSeenNclexFamilies(params.seenFamilies)) return null;
  const familyWhere = isNursingFieldId(params.fieldId)
    ? unseenNclexFamilyWhere(params.seenFamilies)
    : unseenStoredFamilyLabelWhere(params.seenFamilies);
  if (!familyWhere) return null;
  const filtered = { AND: [params.where, familyWhere] };
  const filteredTotal = await prisma.questionBankItem.count({ where: filtered });
  if (filteredTotal <= 0) return null;

  const want = Math.max(1, params.want);
  const pull = Math.min(
    QUESTION_BANK_SAMPLE_MAX_PULL,
    Math.max(want * (params.pullMultiplier ?? 4), want + 20)
  );
  const unseenRows =
    filteredTotal <= want
      ? await prisma.questionBankItem.findMany({ where: filtered })
      : await sampleQuestionBankRows({ where: filtered, pull, total: filteredTotal });
  const unseen = dedupeSamplePool(shuffleBankItems(unseenRows.map(rowToBankItem))).slice(0, want);
  if (unseen.length >= want) return unseen;

  const total = await prisma.questionBankItem.count({ where: params.where });
  if (total <= 0) return unseen;
  const moreRows =
    total <= want
      ? await prisma.questionBankItem.findMany({ where: params.where })
      : await sampleQuestionBankRows({ where: params.where, pull, total });
  return dedupeSamplePool([...unseen, ...shuffleBankItems(moreRows.map(rowToBankItem))]).slice(0, want);
}

/**
 * Prisma filter for one deliberate format.
 * Mixed and a blank subject omit subjectId so the sample is the whole field.
 * Ineligible ids are excluded with the same SQL rule the inventory count uses.
 */
export function activeItemsByFormatWhere(params: {
  fieldId: string;
  subjectId?: string | null;
  formatBucket: "ngn" | "case";
  taskCategory?: string | null;
  ineligibleIds?: readonly string[];
  /** Plain MCQs wearing an NGN or case label. They stay in standard practice. */
  reclassifiedIds?: readonly string[];
}): Prisma.QuestionBankItemWhereInput {
  const subjectId = params.subjectId?.trim();
  const base =
    subjectId && subjectId !== "__mixed__"
      ? activeSubjectWhere(params.fieldId, subjectId, params.taskCategory)
      : activeFieldWhere(params.fieldId, params.taskCategory);
  const blocked = (params.ineligibleIds ?? []).map((id) => id.trim()).filter(Boolean);
  const reclassified = (params.reclassifiedIds ?? []).map((id) => id.trim()).filter(Boolean);
  return {
    AND: [
      base,
      formatBucketItemTypeWhere(params.formatBucket),
      ...(blocked.length > 0 ? [{ id: { notIn: blocked } }] : []),
      ...(reclassified.length > 0 ? [{ id: { notIn: reclassified } }] : []),
    ],
  };
}

/**
 * Student-eligible rows in one inventory format bucket.
 * Field-wide when subjectId is omitted or mixed, so a Mixed topics set draws
 * from the same pool the format card counts. Case groups are warmed first so
 * the in-memory eligibility check agrees with STUDENT_ELIGIBLE_SQL.
 */
export async function sampleActiveItemsByFormat(params: {
  fieldId: string;
  subjectId?: string | null;
  count: number;
  formatBucket: "ngn" | "case";
  taskCategory?: string | null;
  /** Nursing: unseen families and answered ids. Other boards: family labels only. */
  seenFamilies?: SeenNclexFamilies;
}): Promise<BankItem[]> {
  const { reclassifiedMcqIds } = await import("@/lib/exam-prep/effective-type");
  const [, blocked, reclassified] = await Promise.all([
    warmCompleteCaseGroups(),
    ineligibleServedIds(params.fieldId),
    reclassifiedMcqIds(params.fieldId),
  ]);
  const where = activeItemsByFormatWhere({
    ...params,
    ineligibleIds: blocked,
    reclassifiedIds: reclassified,
  });
  const want = Math.max(1, params.count);
  const preferred = await samplePreferringUnseenNclexFamilies({
    fieldId: params.fieldId,
    where,
    want,
    seenFamilies: params.seenFamilies,
    pullMultiplier: 4,
  });
  if (preferred) return preferred;
  const total = await prisma.questionBankItem.count({ where });
  if (total === 0) return [];

  if (total <= want) {
    const rows = await prisma.questionBankItem.findMany({ where });
    return dedupeSamplePool(shuffleBankItems(rows.map(rowToBankItem))).slice(0, want);
  }

  const pull = Math.min(QUESTION_BANK_SAMPLE_MAX_PULL, Math.max(want * 4, want + 20));
  const rows = await sampleQuestionBankRows({ where, pull, total });
  return shuffleBankItems(dedupeSamplePool(rows.map(rowToBankItem))).slice(0, want);
}

/**
 * Random sample of the active questions in one blueprint area.
 * The where matches the chip count: explicit clientNeeds, otherwise the
 * subjects exclusively assigned to that area.
 */
export async function sampleQuestionBankItemsForBlueprintArea(params: {
  fieldId: string;
  blueprintAreaId: string;
  count: number;
  /** Bank ids to leave out when a retake should avoid items just seen. */
  excludeIds?: string[];
  /** Extra gate, ANDed with the area filter. Readiness uses this for open QA flags. */
  extraWhere?: Prisma.QuestionBankItemWhereInput;
  /** Nursing: unseen families and answered ids. Other boards: family labels only. */
  seenFamilies?: SeenNclexFamilies;
}): Promise<BankItem[]> {
  if (!isBlueprintAreaId(params.fieldId, params.blueprintAreaId)) return [];
  const want = Math.max(1, params.count);
  const exclude = (params.excludeIds ?? []).filter(Boolean);
  const where: Prisma.QuestionBankItemWhereInput = params.extraWhere
    ? {
        AND: [
          activeBlueprintAreaWhere(params.fieldId, params.blueprintAreaId),
          usmleStepSeparationWhere(params.fieldId),
          ...(exclude.length ? [{ id: { notIn: exclude } }] : []),
          params.extraWhere,
        ],
      }
    : {
        ...activeBlueprintAreaWhere(params.fieldId, params.blueprintAreaId),
        ...usmleStepSeparationWhere(params.fieldId),
        ...(exclude.length ? { id: { notIn: exclude } } : {}),
      };
  const preferred = await samplePreferringUnseenNclexFamilies({
    fieldId: params.fieldId,
    where,
    want,
    seenFamilies: params.seenFamilies,
  });
  if (preferred) return preferred;
  const total = await prisma.questionBankItem.count({ where });
  if (total === 0) return [];
  if (total <= want) {
    const rows = await prisma.questionBankItem.findMany({ where });
    return dedupeSamplePool(shuffleBankItems(rows.map(rowToBankItem))).slice(0, want);
  }
  const pull = Math.min(QUESTION_BANK_SAMPLE_MAX_PULL, Math.max(want * 2, want + 40));
  const rows = await sampleQuestionBankRows({ where, pull, total });
  return shuffleBankItems(dedupeSamplePool(rows.map(rowToBankItem))).slice(0, want);
}

/** Active published questions in one blueprint area. Same where as the chip sample. */
export async function countBlueprintAreaQuestions(
  fieldId: string,
  blueprintAreaId: string
): Promise<number> {
  if (!isBlueprintAreaId(fieldId, blueprintAreaId)) return 0;
  const { ineligibleServedIds } = await import("@/lib/exam-prep/student-eligibility");
  const blocked = await ineligibleServedIds(fieldId);
  return prisma.questionBankItem.count({
    where: {
      ...activeBlueprintAreaWhere(fieldId, blueprintAreaId),
      ...usmleStepSeparationWhere(fieldId),
      ...(blocked.length > 0 ? { id: { notIn: blocked } } : {}),
    },
  });
}

/**
 * Subject-agnostic sample keyed by blueprintTopic tags.
 * Used for NCLEX Study Hub topic practice so wrongly filed subjects still serve on-topic items.
 */
export async function sampleQuestionBankItemsByBlueprintTopics(params: {
  fieldId: string;
  blueprintTopics: string[];
  count: number;
  /** USMLE weak areas: stored tag plus a stem that is actually about that topic. */
  requireStemMatch?: boolean;
  /** Nursing: unseen families and answered ids. Other boards: family labels only. */
  seenFamilies?: SeenNclexFamilies;
}): Promise<BankItem[]> {
  const topics = params.blueprintTopics.map((t) => t.trim()).filter(Boolean);
  if (topics.length === 0) return [];

  const want = Math.max(1, params.count);
  if (params.requireStemMatch) {
    const { items } = await loadOnTopicWeakAreaItems({
      fieldId: params.fieldId,
      subjectId: topics[0]!,
      blueprintTopics: topics,
    });
    const shuffled = shuffleBankItems(items);
    if (isNursingFieldId(params.fieldId) && params.seenFamilies) {
      return takeQuestionsByFamily(shuffled, want, params.seenFamilies.keys);
    }
    if (!isNursingFieldId(params.fieldId) && poolHasStoredQuestionFamily(shuffled)) {
      return takeQuestionsByFamily(
        shuffled,
        want,
        new Set(params.seenFamilies?.familyLabels ?? [])
      );
    }
    return shuffled.slice(0, want);
  }
  const where = {
    fieldId: params.fieldId,
    active: true as const,
    qaPassed: true as const,
    blueprintTopic: { in: topics },
    ...usmleStepSeparationWhere(params.fieldId),
  };

  const preferred = await samplePreferringUnseenNclexFamilies({
    fieldId: params.fieldId,
    where,
    want,
    seenFamilies: params.seenFamilies,
    pullMultiplier: 4,
  });
  if (preferred) return preferred;

  const total = await prisma.questionBankItem.count({ where });
  if (total === 0) return [];

  const pull = Math.min(
    QUESTION_BANK_SAMPLE_MAX_PULL,
    Math.max(want * 4, want + 20)
  );
  const rows = await sampleQuestionBankRows({ where, pull, total });
  return dedupeSamplePool(shuffleBankItems(rows.map(rowToBankItem))).slice(0, want);
}

const ON_TOPIC_SCAN_CAP = 1000;

/**
 * Rows whose stored topic tag equals the weak area, then the on-topic gate.
 * `tagged` is the raw tag count. `items` are the ones a session may serve.
 */
export async function loadOnTopicWeakAreaItems(params: {
  fieldId: string;
  subjectId: string;
  blueprintTopics?: string[];
}): Promise<{ tagged: number; items: BankItem[] }> {
  const topics = (params.blueprintTopics ?? []).map((topic) => topic.trim()).filter(Boolean);
  const where = {
    fieldId: params.fieldId,
    active: true as const,
    qaPassed: true as const,
    ...(topics.length ? { blueprintTopic: { in: topics } } : { subjectId: params.subjectId }),
    ...usmleStepSeparationWhere(params.fieldId),
  };
  const tagged = await prisma.questionBankItem.count({ where });
  if (tagged === 0) return { tagged: 0, items: [] };

  const { isNclexClientNeedsArea } = await import("@/lib/learning/weak-area-on-topic");
  const clientNeedsArea = !topics.length && isNursingFieldId(params.fieldId) && isNclexClientNeedsArea(params.subjectId);
  const rows = await prisma.questionBankItem.findMany({
    where: clientNeedsArea ? { ...where, clientNeeds: { not: null } } : where,
    take: Math.min(tagged, ON_TOPIC_SCAN_CAP),
  });
  const { weakAreaItemIsOnTopic } = await import("@/lib/learning/weak-area-on-topic");
  const target = { subjectId: params.subjectId, blueprintTopics: topics };
  const items = retainStudentEligibleBankItems(rows.map(rowToBankItem)).filter((item) =>
    weakAreaItemIsOnTopic(item, target, params.fieldId)
  );
  return { tagged, items };
}

/** Correctly tagged served questions, and how many stored tags missed that bar. */
export async function countOnTopicWeakArea(params: {
  fieldId: string;
  subjectId: string;
  blueprintTopics?: string[];
}): Promise<{ tagged: number; correct: number }> {
  const { tagged, items } = await loadOnTopicWeakAreaItems(params);
  return { tagged, correct: items.length };
}

/**
 * Weak-area session: only questions whose own topic tag equals the weak area
 * and, for USMLE blueprint topics, whose stem is about that topic.
 * Missed items first, then unseen. Previously correct items are left out.
 */
export async function sampleWeakAreaItems(params: {
  userId: string;
  fieldId: string;
  subjectId: string;
  blueprintTopics?: string[];
  limit: number;
  /** Answered families. Loaded for nursing when omitted. */
  seenFamilies?: SeenNclexFamilies;
}): Promise<BankItem[]> {
  const { pickWrongOrUnseen } = await import("@/lib/learning/weak-areas-from-attempts");
  const { items } = await loadOnTopicWeakAreaItems({
    fieldId: params.fieldId,
    subjectId: params.subjectId,
    blueprintTopics: params.blueprintTopics,
  });
  const attempts = await prisma.questionAttempt.findMany({
    where: { userId: params.userId, fieldId: params.fieldId, subjectId: params.subjectId },
    select: { bankItemId: true, questionKey: true, correct: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 2000,
  });
  const seen = new Set<string>();
  const attemptRows: { id: string; correct: boolean }[] = [];
  for (const row of attempts) {
    const id = row.bankItemId || row.questionKey;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    attemptRows.push({ id, correct: row.correct });
  }
  const want = Math.max(1, params.limit);
  const ranked = pickWrongOrUnseen(shuffleBankItems(items), attemptRows, items.length);
  if (isNursingFieldId(params.fieldId)) {
    const seenFamilies =
      params.seenFamilies ??
      (await loadSeenNclexFamilies(params.userId, params.fieldId));
    return takeQuestionsByFamily(ranked, want, seenFamilies.keys);
  }
  if (!poolHasStoredQuestionFamily(ranked)) return ranked.slice(0, want);
  return takeQuestionsByFamily(
    ranked,
    want,
    new Set(params.seenFamilies?.familyLabels ?? [])
  );
}

/** Serve-ready rows tagged with any of the blueprint topic matchers (tag-only). */
export async function countActiveQuestionBankItemsByBlueprintTopics(params: {
  fieldId: string;
  blueprintTopics: string[];
}): Promise<number> {
  const topics = params.blueprintTopics.map((t) => t.trim()).filter(Boolean);
  if (topics.length === 0) return 0;

  const { ineligibleServedIds } = await import("@/lib/exam-prep/student-eligibility");
  const blocked = await ineligibleServedIds(params.fieldId);

  return prisma.questionBankItem.count({
    where: {
      fieldId: params.fieldId,
      active: true as const,
      qaPassed: true as const,
      blueprintTopic: { in: topics },
      ...usmleStepSeparationWhere(params.fieldId),
      ...(blocked.length > 0 ? { id: { notIn: blocked } } : {}),
    },
  });
}

/** On-topic blueprint pool: stored tag plus a stem about that topic. */
export async function countOnTopicBlueprintInventory(params: {
  fieldId: string;
  blueprintTopics: string[];
}): Promise<{ total: number; formats: FormatCounts }> {
  const topics = params.blueprintTopics.map((topic) => topic.trim()).filter(Boolean);
  if (topics.length === 0) return { total: 0, formats: emptyFormatCounts() };
  const { items } = await loadOnTopicWeakAreaItems({
    fieldId: params.fieldId,
    subjectId: topics[0]!,
    blueprintTopics: topics,
  });
  const formats = emptyFormatCounts();
  for (const item of items) {
    formats[classifyQuestionFormat(item.itemType, false)] += 1;
  }
  return { total: items.length, formats };
}

/** Tag-only blueprint topic pool split by deliberate-practice format buckets. */
export async function countBlueprintTopicPracticeInventory(params: {
  fieldId: string;
  blueprintTopics: string[];
}): Promise<{ total: number; formats: FormatCounts }> {
  const topics = params.blueprintTopics.map((t) => t.trim()).filter(Boolean);
  if (topics.length === 0) {
    return { total: 0, formats: emptyFormatCounts() };
  }

  const { ineligibleServedIds } = await import("@/lib/exam-prep/student-eligibility");
  const blocked = await ineligibleServedIds(params.fieldId);

  const rows = await prisma.questionBankItem.findMany({
    where: {
      fieldId: params.fieldId,
      active: true as const,
      qaPassed: true as const,
      blueprintTopic: { in: topics },
      ...usmleStepSeparationWhere(params.fieldId),
      ...(blocked.length > 0 ? { id: { notIn: blocked } } : {}),
    },
    select: { itemType: true },
  });

  const formats = emptyFormatCounts();
  for (const row of rows) {
    const bucket = classifyQuestionFormat(row.itemType, false);
    formats[bucket] += 1;
  }
  return { total: rows.length, formats };
}

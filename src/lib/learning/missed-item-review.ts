import { sqlQuery } from "@/lib/db";
import { bankFieldIdsForPractice, bankRowMatchesPracticeField } from "@/lib/edtech/exam-item-scope";
import { STUDENT_ELIGIBLE_SQL } from "@/lib/exam-prep/student-eligibility-sql";
import { reviewFieldIdsForQuery } from "@/lib/learning/review-queue-launch";
import {
  applyMissedReviewEvent,
  chooseDueReviewSet,
  MISSED_REVIEW_SIBLING_CANDIDATES,
  MISSED_REVIEW_TOPIC_SCAN,
  MISSED_REVIEW_UNTOPICED_SCAN,
  missedReviewTopicKey,
  resolveMissedReviewTimeZone,
  servedLinkMatches,
  MISSED_REVIEW_LINK_MAX_AGE_MS,
  selectDueReviewRows,
  type DueReviewPick,
  type MissedReviewState,
} from "@/lib/learning/missed-item-schedule";
import { readStoredStudyTimeZone } from "@/lib/learning/today-set-preference";
import { classifyDueItem } from "@/lib/learning/missed-item-classify";
import { prisma } from "@/lib/prisma";
import { normalizeFieldId } from "@/lib/subjects/field-ids";

type DueRow = {
  fieldId: string;
  itemId: string;
  topicKey: string | null;
  nextDue: Date;
};

const bankSelect = {
  id: true,
  fieldId: true,
  stepLevel: true,
  active: true,
  qaPassed: true,
  blueprintTopic: true,
  topicCategory: true,
  subjectId: true,
} as const;

function stateFromRow(row: {
  itemId: string;
  topicKey: string | null;
  stage: number;
  nextDue: Date;
  lastSessionId: string | null;
  clearedAt: Date | null;
  lastMissAt: Date | null;
  lastReviewAt: Date | null;
}): MissedReviewState | null {
  if (row.stage !== 0 && row.stage !== 1 && row.stage !== 2) return null;
  return {
    itemId: row.itemId,
    topicKey: row.topicKey,
    stage: row.stage,
    nextDue: row.nextDue,
    lastSessionId: row.lastSessionId,
    clearedAt: row.clearedAt,
    lastMissAt: row.lastMissAt,
    lastReviewAt: row.lastReviewAt,
  };
}

function scheduleData(state: MissedReviewState, itemId: string) {
  return {
    itemId,
    topicKey: state.topicKey,
    stage: state.stage,
    nextDue: state.nextDue,
    lastSessionId: state.lastSessionId,
    lastMissAt: state.lastMissAt,
    lastReviewAt: state.lastReviewAt,
    clearedAt: state.clearedAt,
  };
}

async function topicFromBank(itemId: string): Promise<string | null> {
  const row = await prisma.questionBankItem.findUnique({
    where: { id: itemId },
    select: { blueprintTopic: true, topicCategory: true, subjectId: true },
  });
  if (!row) return null;
  return missedReviewTopicKey(row);
}

/** Topic on a published clinical item, keyed by `ngn:<id>:v<n>`. */
export async function publishedClinicalTopics(fieldId: string): Promise<Map<string, string | null>> {
  const { loadSlimPublishedCatalog } = await import("@/lib/marketing/clinical-extra-http");
  const { ngnQuestionKey } = await import("@/lib/assessment/question-key");
  const catalog = await loadSlimPublishedCatalog(fieldId);
  const topics = new Map<string, string | null>();
  for (const unit of catalog.standalones) {
    topics.set(
      ngnQuestionKey(unit.item.id, unit.item.version),
      missedReviewTopicKey({
        blueprintTopic: unit.item.clientNeeds?.subcategory,
        subjectId: unit.subjectId,
      })
    );
  }
  for (const unit of catalog.cases) {
    const topic = missedReviewTopicKey({
      blueprintTopic: unit.caseDoc.primaryClientNeed,
      subjectId: unit.subjectId,
    });
    for (const item of unit.items) {
      topics.set(ngnQuestionKey(item.id, item.version), topic);
    }
  }
  return topics;
}

async function topicForNewMiss(itemId: string, fieldId: string): Promise<string | null> {
  if (itemId.startsWith("ngn:")) {
    try {
      return (await publishedClinicalTopics(fieldId)).get(itemId) ?? null;
    } catch (error) {
      console.warn("[missed-item-review] clinical topic lookup failed", error);
      return null;
    }
  }
  return topicFromBank(itemId);
}

type ScheduleClient = Pick<typeof prisma, "missedItemReview">;

async function findScheduleRow(db: ScheduleClient, userId: string, fieldId: string, itemId: string) {
  return db.missedItemReview.findFirst({
    where: { userId, fieldId: { in: reviewFieldIdsForQuery(fieldId) }, itemId },
  });
}

/** Server-side schedule write. Do not import this module from a client component. */
export async function recordMissedReviewForAttempt(input: {
  userId: string;
  fieldId: string;
  correct: boolean;
  sessionId?: string | null;
  question: {
    bankItemId?: string | null;
    blueprintTopic?: string | null;
    topicCategory?: string | null;
    subjectId?: string | null;
  };
  /** Browser IANA zone. A stored account zone wins when the app has one. */
  timeZone?: string | null;
}): Promise<void> {
  const servedId = input.question.bankItemId ?? null;
  let storedZone: string | null = null;
  try {
    storedZone = await readStoredStudyTimeZone(input.userId);
  } catch (error) {
    console.warn(
      "[missed-item-review] time zone lookup failed",
      error instanceof Error ? error.message : error
    );
  }
  try {
    await recordMissedReviewFromAttempt({
      userId: input.userId,
      fieldId: input.fieldId,
      itemId: servedId,
      topicKey: missedReviewTopicKey({
        blueprintTopic: input.question.blueprintTopic,
        topicCategory: input.question.topicCategory,
        subjectId: input.question.subjectId,
      }),
      correct: input.correct,
      sessionId: input.sessionId,
      timeZone: resolveMissedReviewTimeZone({
        stored: storedZone,
        requested: input.timeZone,
      }),
    });
  } catch (error) {
    console.warn(
      "[missed-item-review] schedule write failed",
      error instanceof Error ? error.message : error
    );
  }
}

function answerCounted(current: MissedReviewState | null, next: MissedReviewState | null): boolean {
  if (!next) return false;
  if (!current) return true;
  return !samePersistedState(current, next);
}

/**
 * Read and write share one transaction. The answered question id is resolved
 * to a schedule row through `servedItemId` when the review set served a sibling.
 * A client-sent schedule id is not an input. A unique-index race reapplies the
 * event on the row that won. An answer that does not move the stage leaves the
 * row, including its served link, unchanged.
 */
export async function recordMissedReviewFromAttempt(input: {
  userId: string;
  fieldId: string;
  /** Question the student answered. */
  itemId: string | null;
  topicKey?: string | null;
  correct: boolean;
  sessionId?: string | null;
  at?: Date;
  timeZone?: string | null;
}): Promise<void> {
  const answeredId = input.itemId?.trim() ?? "";
  const fieldId = normalizeFieldId(input.fieldId.trim());
  if (!answeredId || !fieldId) return;

  const hintedTopic = missedReviewTopicKey({ blueprintTopic: input.topicKey });
  const at = input.at ?? new Date();
  const fieldIds = reviewFieldIdsForQuery(fieldId);

  const clearedLink = { servedItemId: null, servedSessionId: null, servedAt: null };

  await prisma.$transaction(async (tx) => {
    const candidate = await tx.missedItemReview.findFirst({
      where: {
        userId: input.userId,
        fieldId: { in: fieldIds },
        clearedAt: null,
        servedItemId: answeredId,
      },
    });
    let linked = candidate;
    if (candidate && !servedLinkMatches(candidate, input.sessionId, at)) {
      linked = null;
      const age = candidate.servedAt ? at.getTime() - candidate.servedAt.getTime() : 0;
      if (candidate.servedAt && age > MISSED_REVIEW_LINK_MAX_AGE_MS) {
        await tx.missedItemReview.update({
          where: { id: candidate.id },
          data: clearedLink,
        });
      }
    }
    const scheduleItemId = linked?.itemId ?? answeredId;
    const existing =
      linked ?? (await findScheduleRow(tx, input.userId, fieldId, scheduleItemId));
    const current = existing ? stateFromRow(existing) : null;
    const topicKey =
      hintedTopic ??
      current?.topicKey ??
      (!input.correct ? await topicForNewMiss(scheduleItemId, fieldId) : null);
    const event = {
      itemId: scheduleItemId,
      correct: input.correct,
      at,
      sessionId: input.sessionId,
      topicKey,
      timeZone: input.timeZone,
    };
    const next = applyMissedReviewEvent(current, event);
    if (!answerCounted(current, next) || !next) return;

    const data = { ...scheduleData(next, scheduleItemId), ...clearedLink };

    if (!existing) {
      const created = await tx.missedItemReview.createMany({
        data: [{ userId: input.userId, fieldId, ...data }],
        skipDuplicates: true,
      });
      if (created.count > 0) return;
      const winner = await findScheduleRow(tx, input.userId, fieldId, scheduleItemId);
      if (!winner) return;
      const replay = applyMissedReviewEvent(stateFromRow(winner), event);
      if (!answerCounted(stateFromRow(winner), replay) || !replay) return;
      await tx.missedItemReview.update({
        where: { id: winner.id },
        data: { ...scheduleData(replay, winner.itemId), ...clearedLink },
      });
      return;
    }

    const updated = await tx.missedItemReview.updateMany({
      where: {
        id: existing.id,
        itemId: existing.itemId,
        stage: existing.stage,
        nextDue: existing.nextDue,
      },
      data,
    });
    if (updated.count > 0) return;

    const fresh = await findScheduleRow(tx, input.userId, fieldId, existing.itemId);
    if (!fresh) return;
    const replay = applyMissedReviewEvent(stateFromRow(fresh), {
      ...event,
      itemId: fresh.itemId,
    });
    if (!answerCounted(stateFromRow(fresh), replay) || !replay) return;
    await tx.missedItemReview.updateMany({
      where: { id: fresh.id, stage: fresh.stage, nextDue: fresh.nextDue },
      data: { ...scheduleData(replay, fresh.itemId), ...clearedLink },
    });
  });
}

const clearedLink = { servedItemId: null, servedSessionId: null, servedAt: null };

/**
 * Store a sibling link for questions this review sitting actually delivered.
 * Expired links are cleared on every call, including a launch with no new swaps.
 * Preflight must not call this.
 */
export async function rememberServedLinks(params: {
  userId: string;
  fieldId: string;
  sessionId: string;
  at?: Date;
  picks: readonly DueReviewPick[];
}): Promise<void> {
  const fieldId = normalizeFieldId(params.fieldId.trim());
  const sessionId = params.sessionId.trim();
  const fieldIds = reviewFieldIdsForQuery(fieldId);
  const swaps = params.picks.filter((pick) => pick.serveId !== pick.scheduleItemId);
  if (!fieldId || fieldIds.length === 0) return;
  const at = params.at ?? new Date();
  const expiredBefore = new Date(at.getTime() - MISSED_REVIEW_LINK_MAX_AGE_MS);
  try {
    await prisma.$transaction(async (tx) => {
      await tx.missedItemReview.updateMany({
        where: {
          userId: params.userId,
          fieldId: { in: fieldIds },
          servedItemId: { not: null },
          servedAt: { lt: expiredBefore },
        },
        data: clearedLink,
      });
      if (!sessionId || swaps.length === 0) return;
      for (const pick of swaps) {
        await tx.missedItemReview.updateMany({
          where: {
            userId: params.userId,
            fieldId: { in: fieldIds },
            itemId: pick.scheduleItemId,
            clearedAt: null,
          },
          data: {
            servedItemId: pick.serveId,
            servedSessionId: sessionId,
            servedAt: at,
          },
        });
      }
    });
  } catch (error) {
    console.warn(
      "[missed-item-review] served link write failed",
      error instanceof Error ? error.message : error
    );
  }
}

/** Drop sibling links when the review sitting ends. */
export async function clearServedLinksForSession(userId: string, sessionId: string): Promise<void> {
  const sitting = sessionId.trim();
  if (!userId.trim() || !sitting) return;
  try {
    await prisma.missedItemReview.updateMany({
      where: { userId, servedSessionId: sitting },
      data: clearedLink,
    });
  } catch (error) {
    console.warn(
      "[missed-item-review] served link clear failed",
      error instanceof Error ? error.message : error
    );
  }
}

function samePersistedState(left: MissedReviewState, right: MissedReviewState): boolean {
  return (
    left.stage === right.stage &&
    left.topicKey === right.topicKey &&
    left.nextDue.getTime() === right.nextDue.getTime() &&
    left.lastSessionId === right.lastSessionId &&
    (left.clearedAt?.getTime() ?? null) === (right.clearedAt?.getTime() ?? null) &&
    (left.lastMissAt?.getTime() ?? null) === (right.lastMissAt?.getTime() ?? null) &&
    (left.lastReviewAt?.getTime() ?? null) === (right.lastReviewAt?.getTime() ?? null)
  );
}

/** Eligibility for the ids we might serve. Not the whole field. */
export async function eligibleServedIds(ids: readonly string[]): Promise<Set<string>> {
  const unique = [...new Set(ids.map((id) => id.trim()).filter((id) => id && !id.startsWith("ngn:")))];
  if (unique.length === 0) return new Set();
  const rows = await sqlQuery<Array<{ id: string }>>(
    `
    SELECT id
    FROM "QuestionBankItem"
    WHERE id = ANY($1::text[])
      AND active = true
      AND "qaPassed" = true
      AND ${STUDENT_ELIGIBLE_SQL}
    `,
    [unique]
  );
  return new Set(rows.map((row) => row.id));
}

async function loadDueRows(userId: string, fieldId: string, now: Date): Promise<DueRow[]> {
  const fieldIds = reviewFieldIdsForQuery(fieldId);
  if (fieldIds.length === 0) return [];
  const rows = await sqlQuery<DueRow[]>(
    `
    SELECT "fieldId", "itemId", "topicKey", "nextDue"
    FROM (
      SELECT
        "fieldId",
        "itemId",
        "topicKey",
        "nextDue",
        CASE WHEN "topicKey" IS NULL OR btrim("topicKey") = '' THEN 1 ELSE 0 END AS untopic,
        ROW_NUMBER() OVER (
          PARTITION BY CASE
            WHEN "topicKey" IS NULL OR btrim("topicKey") = '' THEN ''
            ELSE "topicKey"
          END
          ORDER BY "nextDue" ASC, "itemId" ASC
        ) AS rn
      FROM "MissedItemReview"
      WHERE "userId" = $1
        AND "fieldId" = ANY($2::text[])
        AND "clearedAt" IS NULL
        AND "nextDue" <= $3
    ) ranked
    WHERE (untopic = 1 AND rn <= $4) OR (untopic = 0 AND rn <= $5)
    ORDER BY "nextDue" ASC, "itemId" ASC
    `,
    [userId, fieldIds, now, MISSED_REVIEW_UNTOPICED_SCAN, MISSED_REVIEW_TOPIC_SCAN]
  );
  return rows.map((row) => ({
    ...row,
    nextDue: row.nextDue instanceof Date ? row.nextDue : new Date(row.nextDue),
  }));
}

async function siblingCandidates(params: {
  fieldId: string;
  topicKey: string;
  excludeIds: ReadonlySet<string>;
}): Promise<string[]> {
  const rows = await prisma.questionBankItem.findMany({
    where: {
      fieldId: { in: bankFieldIdsForPractice(params.fieldId) },
      active: true,
      qaPassed: true,
      OR: [
        { blueprintTopic: params.topicKey },
        { topicCategory: params.topicKey },
        { subjectId: params.topicKey },
      ],
    },
    select: bankSelect,
    take: MISSED_REVIEW_SIBLING_CANDIDATES,
  });
  return rows
    .filter((row) => bankRowMatchesPracticeField(row, params.fieldId))
    .filter((row) => missedReviewTopicKey(row) === params.topicKey)
    .filter((row) => !params.excludeIds.has(row.id))
    .map((row) => row.id);
}

/**
 * Read-only due set. Page loads and preflight must not write.
 * A retired bank item is paired with a sibling in `serveId`. The schedule row
 * moves only when that answer is saved.
 */
export async function planDueMissedReviews(params: {
  userId: string;
  fieldId: string;
  now?: Date;
}): Promise<{ picks: DueReviewPick[] }> {
  const fieldId = normalizeFieldId(params.fieldId.trim());
  if (!fieldId || reviewFieldIdsForQuery(fieldId).length === 0) return { picks: [] };
  const now = params.now ?? new Date();
  const dueRows = selectDueReviewRows(await loadDueRows(params.userId, fieldId, now));
  if (dueRows.length === 0) return { picks: [] };

  const ngnIds = dueRows.filter((row) => row.itemId.startsWith("ngn:")).map((row) => row.itemId);
  let published = new Set<string>();
  let clinicalTopics = new Map<string, string | null>();
  if (ngnIds.length > 0) {
    try {
      const { loadPublishedClinicalKeys } = await import("@/lib/marketing/clinical-extra-http");
      published = await loadPublishedClinicalKeys(fieldId);
      clinicalTopics = await publishedClinicalTopics(fieldId);
    } catch (error) {
      console.warn("[missed-item-review] published clinical lookup failed", error);
    }
  }

  const bankIds = dueRows.filter((row) => !row.itemId.startsWith("ngn:")).map((row) => row.itemId);
  const bankRows = bankIds.length
    ? await prisma.questionBankItem.findMany({
        where: { id: { in: bankIds } },
        select: bankSelect,
      })
    : [];
  const bankById = new Map(bankRows.map((row) => [row.id, row]));
  const dueEligible = await eligibleServedIds(bankIds);

  const preliminary = dueRows.map((row) => {
    const bank = bankById.get(row.itemId);
    return classifyDueItem(
      {
        itemId: row.itemId,
        topicKey: row.topicKey,
        nextDue: row.nextDue instanceof Date ? row.nextDue : new Date(row.nextDue),
        active: bank?.active,
        qaPassed: bank?.qaPassed,
        fieldId: bank?.fieldId,
        stepLevel: bank?.stepLevel,
        studentEligible: bank ? dueEligible.has(bank.id) : false,
        publishedClinical: published.has(row.itemId),
        clinicalTopic: clinicalTopics.get(row.itemId) ?? null,
      },
      fieldId
    );
  });

  const topics = [
    ...new Set(
      preliminary.flatMap((row) => (!row.servable && !row.clinical && row.topicKey ? [row.topicKey] : []))
    ),
  ];
  const taken = new Set(dueRows.map((row) => row.itemId));
  const siblingsByTopic = new Map<string, string[]>();
  if (topics.length > 0) {
    const pools = await Promise.all(
      topics.map(async (topicKey) => {
        const ids = await siblingCandidates({
          fieldId,
          topicKey,
          excludeIds: taken,
        });
        return [topicKey, ids] as const;
      })
    );
    const siblingIds = pools.flatMap(([, ids]) => ids);
    const siblingEligible = await eligibleServedIds(siblingIds);
    for (const [topicKey, ids] of pools) {
      siblingsByTopic.set(
        topicKey,
        ids.filter((id) => siblingEligible.has(id))
      );
    }
  }

  const clinicalSiblingsByTopic = new Map<string, string[]>();
  if (preliminary.some((row) => row.clinical && !row.servable && row.topicKey)) {
    for (const [key, topic] of clinicalTopics) {
      if (!topic || !published.has(key) || taken.has(key)) continue;
      const list = clinicalSiblingsByTopic.get(topic) ?? [];
      list.push(key);
      clinicalSiblingsByTopic.set(topic, list);
    }
    for (const ids of clinicalSiblingsByTopic.values()) ids.sort();
  }

  return {
    picks: chooseDueReviewSet({
      due: preliminary,
      siblingsByTopic,
      clinicalSiblingsByTopic,
      now,
    }),
  };
}

/** How many missed questions are due. Read-only. */
export async function countDueMissedReviews(params: {
  userId: string;
  fieldId: string;
  now?: Date;
}): Promise<number> {
  const plan = await planDueMissedReviews(params);
  return plan.picks.length;
}

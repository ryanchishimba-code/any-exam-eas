import { Prisma } from "@prisma/client";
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
  reviewScheduleItemId?: string | null;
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
      itemId: input.reviewScheduleItemId?.trim() || servedId,
      serveId: servedId,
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

type ScheduleRow = NonNullable<Awaited<ReturnType<typeof findScheduleRow>>>;

/**
 * Move a row onto a new item id only when that id is still free.
 * A failing INSERT/UPDATE aborts the Postgres transaction, so conflicts are
 * expressed as zero rows instead of a unique-index error.
 */
async function retargetIfFree(
  tx: Prisma.TransactionClient,
  existing: Pick<ScheduleRow, "id" | "itemId" | "stage" | "nextDue">,
  data: ReturnType<typeof scheduleData>
): Promise<boolean> {
  if (data.itemId === existing.itemId) {
    const updated = await tx.missedItemReview.updateMany({
      where: {
        id: existing.id,
        itemId: existing.itemId,
        stage: existing.stage,
        nextDue: existing.nextDue,
      },
      data,
    });
    return updated.count > 0;
  }
  const moved = await tx.$executeRaw`
    UPDATE "MissedItemReview" AS src
    SET
      "itemId" = ${data.itemId},
      "topicKey" = ${data.topicKey},
      "stage" = ${data.stage},
      "nextDue" = ${data.nextDue},
      "lastSessionId" = ${data.lastSessionId},
      "lastMissAt" = ${data.lastMissAt},
      "lastReviewAt" = ${data.lastReviewAt},
      "clearedAt" = ${data.clearedAt},
      "updatedAt" = NOW()
    WHERE src."id" = ${existing.id}
      AND src."itemId" = ${existing.itemId}
      AND src."stage" = ${existing.stage}
      AND src."nextDue" = ${existing.nextDue}
      AND NOT EXISTS (
        SELECT 1 FROM "MissedItemReview" AS dest
        WHERE dest."userId" = src."userId"
          AND dest."fieldId" = src."fieldId"
          AND dest."itemId" = ${data.itemId}
          AND dest."id" <> src."id"
      )
  `;
  return Number(moved) > 0;
}

async function mergeOntoDestination(
  tx: Prisma.TransactionClient,
  destination: ScheduleRow,
  sourceId: string,
  event: {
    correct: boolean;
    at: Date;
    sessionId?: string | null;
    topicKey: string | null;
    timeZone?: string | null;
  }
): Promise<void> {
  const base = stateFromRow(destination);
  const merged = base
    ? applyMissedReviewEvent(base, {
        itemId: destination.itemId,
        correct: event.correct,
        at: event.at,
        sessionId: event.sessionId,
        topicKey: event.topicKey,
        timeZone: event.timeZone,
      })
    : null;
  if (merged) {
    await tx.missedItemReview.update({
      where: { id: destination.id },
      data: scheduleData(merged, destination.itemId),
    });
  }
  if (sourceId !== destination.id) {
    await tx.missedItemReview.update({
      where: { id: sourceId },
      data: { clearedAt: event.at },
    });
  }
}

/**
 * Read and write share one transaction. A unique-index race reapplies the
 * event on the row that won, including when a sibling was the question served.
 * The due set itself is chosen earlier and is not shortened here.
 */
export async function recordMissedReviewFromAttempt(input: {
  userId: string;
  fieldId: string;
  itemId: string | null;
  /** Question the student actually answered, when it differs from the schedule row. */
  serveId?: string | null;
  topicKey?: string | null;
  correct: boolean;
  sessionId?: string | null;
  at?: Date;
  timeZone?: string | null;
}): Promise<void> {
  const itemId = input.itemId?.trim() ?? "";
  const fieldId = normalizeFieldId(input.fieldId.trim());
  const serveId = input.serveId?.trim() || itemId;
  if (!itemId || !fieldId) return;

  const hintedTopic = missedReviewTopicKey({ blueprintTopic: input.topicKey });
  const lookedUpTopic =
    hintedTopic || input.correct ? null : await topicForNewMiss(itemId, fieldId);
  const at = input.at ?? new Date();

  await prisma.$transaction(async (tx) => {
    const existing = await findScheduleRow(tx, input.userId, fieldId, itemId);
    const current = existing ? stateFromRow(existing) : null;
    const topicKey = hintedTopic ?? lookedUpTopic ?? current?.topicKey ?? null;
    const next = applyMissedReviewEvent(current, {
      itemId,
      correct: input.correct,
      at,
      sessionId: input.sessionId,
      topicKey,
      timeZone: input.timeZone,
    });
    const state = next ?? current;
    if (!state) return;
    if (current && next && samePersistedState(current, next) && serveId === itemId) return;

    const targetId = serveId !== itemId ? serveId : state.itemId;
    const data = scheduleData(
      { ...state, itemId: targetId, topicKey: state.topicKey ?? topicKey },
      targetId
    );
    const event = {
      correct: input.correct,
      at,
      sessionId: input.sessionId,
      topicKey,
      timeZone: input.timeZone,
    };

    if (!existing) {
      const created = await tx.missedItemReview.createMany({
        data: [{ userId: input.userId, fieldId, ...data }],
        skipDuplicates: true,
      });
      if (created.count > 0) return;
      const winner = await findScheduleRow(tx, input.userId, fieldId, targetId);
      if (!winner) return;
      await mergeOntoDestination(tx, winner, winner.id, event);
      return;
    }

    if (targetId !== existing.itemId) {
      const destination = await findScheduleRow(tx, input.userId, fieldId, targetId);
      if (destination && destination.id !== existing.id) {
        await mergeOntoDestination(tx, destination, existing.id, event);
        return;
      }
    }

    if (await retargetIfFree(tx, existing, data)) return;

    const destination =
      targetId === existing.itemId
        ? null
        : await findScheduleRow(tx, input.userId, fieldId, targetId);
    if (destination && destination.id !== existing.id) {
      await mergeOntoDestination(tx, destination, existing.id, event);
      return;
    }

    const fresh = await findScheduleRow(tx, input.userId, fieldId, itemId);
    if (!fresh) return;
    const replay = applyMissedReviewEvent(stateFromRow(fresh), {
      itemId: fresh.itemId,
      correct: input.correct,
      at,
      sessionId: input.sessionId,
      topicKey,
      timeZone: input.timeZone,
    });
    if (!replay) return;
    const replayId = serveId !== fresh.itemId ? serveId : replay.itemId;
    await retargetIfFree(
      tx,
      fresh,
      scheduleData({ ...replay, itemId: replayId, topicKey: replay.topicKey ?? topicKey }, replayId)
    );
  });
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

  return {
    picks: chooseDueReviewSet({ due: preliminary, siblingsByTopic, now }),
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

import { filterBankRowsForPracticeField } from "@/lib/edtech/exam-item-scope";
import { ineligibleServedIds } from "@/lib/exam-prep/student-eligibility";
import { reviewFieldIdsForQuery } from "@/lib/learning/review-queue-launch";
import {
  applyMissedReviewEvent,
  chooseDueReviewSet,
  MISSED_REVIEW_DUE_SCAN_LIMIT,
  missedReviewTopicKey,
  passesServeGate,
  type DueReviewCandidate,
  type MissedReviewState,
} from "@/lib/learning/missed-item-schedule";
import { prisma } from "@/lib/prisma";
import { normalizeFieldId } from "@/lib/subjects/field-ids";

type BankFact = {
  id: string;
  fieldId: string;
  stepLevel: string | null;
  active: boolean;
  qaPassed: boolean;
  blueprintTopic: string | null;
  topicCategory: string | null;
  subjectId: string | null;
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

async function topicFromBank(itemId: string): Promise<string | null> {
  const row = await prisma.questionBankItem.findUnique({
    where: { id: itemId },
    select: { blueprintTopic: true, topicCategory: true, subjectId: true },
  });
  if (!row) return null;
  return missedReviewTopicKey(row);
}

/**
 * Writes the schedule from a saved attempt. A correct answer on an item the
 * student has never missed does not create a row. QuestionMastery is not touched.
 */
export async function recordMissedReviewFromAttempt(input: {
  userId: string;
  fieldId: string;
  itemId: string | null;
  topicKey?: string | null;
  correct: boolean;
  sessionId?: string | null;
  at?: Date;
}): Promise<void> {
  const itemId = input.itemId?.trim() ?? "";
  const fieldId = normalizeFieldId(input.fieldId.trim());
  if (!itemId || !fieldId) return;

  const existing = await prisma.missedItemReview.findUnique({
    where: { userId_fieldId_itemId: { userId: input.userId, fieldId, itemId } },
  });
  const current = existing ? stateFromRow(existing) : null;
  const topicKey =
    missedReviewTopicKey({ blueprintTopic: input.topicKey }) ??
    current?.topicKey ??
    (input.correct ? null : await topicFromBank(itemId));

  const next = applyMissedReviewEvent(current, {
    itemId,
    correct: input.correct,
    at: input.at ?? new Date(),
    sessionId: input.sessionId,
    topicKey,
  });
  if (!next) return;
  if (current && samePersistedState(current, next)) return;

  await prisma.missedItemReview.upsert({
    where: { userId_fieldId_itemId: { userId: input.userId, fieldId, itemId: next.itemId } },
    create: {
      userId: input.userId,
      fieldId,
      itemId: next.itemId,
      topicKey: next.topicKey,
      stage: next.stage,
      nextDue: next.nextDue,
      lastSessionId: next.lastSessionId,
      lastMissAt: next.lastMissAt,
      lastReviewAt: next.lastReviewAt,
      clearedAt: next.clearedAt,
    },
    update: {
      topicKey: next.topicKey,
      stage: next.stage,
      nextDue: next.nextDue,
      lastSessionId: next.lastSessionId,
      lastMissAt: next.lastMissAt,
      lastReviewAt: next.lastReviewAt,
      clearedAt: next.clearedAt,
    },
  });
}

function samePersistedState(left: MissedReviewState, right: MissedReviewState): boolean {
  return (
    left.stage === right.stage &&
    left.topicKey === right.topicKey &&
    left.nextDue.getTime() === right.nextDue.getTime() &&
    left.lastSessionId === right.lastSessionId &&
    left.clearedAt?.getTime() === right.clearedAt?.getTime() &&
    left.lastMissAt?.getTime() === right.lastMissAt?.getTime() &&
    left.lastReviewAt?.getTime() === right.lastReviewAt?.getTime()
  );
}

function servableFact(row: BankFact | undefined, fieldId: string, blocked: ReadonlySet<string>): boolean {
  if (!row) return false;
  if (!filterBankRowsForPracticeField([row], fieldId).length) return false;
  return passesServeGate({
    active: row.active,
    qaPassed: row.qaPassed,
    studentEligible: !blocked.has(row.id),
  });
}

async function siblingIdsForTopic(params: {
  fieldId: string;
  topicKey: string;
  excludeIds: readonly string[];
  blocked: ReadonlySet<string>;
}): Promise<string[]> {
  const excluded = new Set(params.excludeIds);
  const rows = await prisma.questionBankItem.findMany({
    where: {
      fieldId: params.fieldId,
      active: true,
      qaPassed: true,
      id: excluded.size > 0 ? { notIn: [...excluded] } : undefined,
      OR: [
        { blueprintTopic: params.topicKey },
        { topicCategory: params.topicKey },
        { subjectId: params.topicKey },
      ],
    },
    select: bankSelect,
    take: 8,
    orderBy: { id: "asc" },
  });
  return rows
    .filter((row) => missedReviewTopicKey(row) === params.topicKey)
    .filter((row) => servableFact(row, params.fieldId, params.blocked))
    .map((row) => row.id);
}

async function planDueSet(params: {
  userId: string;
  fieldId: string;
  now: Date;
}): Promise<{ picks: ReturnType<typeof chooseDueReviewSet>; fieldByItem: Map<string, string> }> {
  const fieldId = normalizeFieldId(params.fieldId.trim());
  const fieldIds = reviewFieldIdsForQuery(fieldId);
  if (!fieldId || fieldIds.length === 0) {
    return { picks: [], fieldByItem: new Map() };
  }

  const dueRows = await prisma.missedItemReview.findMany({
    where: {
      userId: params.userId,
      fieldId: { in: fieldIds },
      clearedAt: null,
      nextDue: { lte: params.now },
    },
    orderBy: [{ nextDue: "asc" }, { itemId: "asc" }],
    take: MISSED_REVIEW_DUE_SCAN_LIMIT,
    select: { fieldId: true, itemId: true, topicKey: true, nextDue: true },
  });
  if (dueRows.length === 0) return { picks: [], fieldByItem: new Map() };

  const blocked = new Set(await ineligibleServedIds(fieldId));
  const facts = await prisma.questionBankItem.findMany({
    where: { id: { in: dueRows.map((row) => row.itemId) } },
    select: bankSelect,
  });
  const byId = new Map(facts.map((row) => [row.id, row]));
  const candidates: DueReviewCandidate[] = dueRows.map((row) => ({
    itemId: row.itemId,
    topicKey: row.topicKey,
    nextDue: row.nextDue,
    servable: servableFact(byId.get(row.itemId), fieldId, blocked),
  }));

  const needsSibling = candidates.some((row) => !row.servable && row.topicKey);
  const siblingsByTopic = new Map<string, string[]>();
  if (needsSibling) {
    const taken = await prisma.missedItemReview.findMany({
      where: { userId: params.userId, fieldId: { in: fieldIds } },
      select: { itemId: true },
    });
    const excludeIds = taken.map((row) => row.itemId);
    const topics = [
      ...new Set(
        candidates.flatMap((row) => (!row.servable && row.topicKey ? [row.topicKey] : []))
      ),
    ];
    await Promise.all(
      topics.map(async (topicKey) => {
        siblingsByTopic.set(
          topicKey,
          await siblingIdsForTopic({ fieldId, topicKey, excludeIds, blocked })
        );
      })
    );
  }

  return {
    picks: chooseDueReviewSet({
      due: candidates,
      siblingsByTopic,
      now: params.now,
    }),
    fieldByItem: new Map(dueRows.map((row) => [row.itemId, row.fieldId])),
  };
}

/** How many missed questions are due, after the serve gate and the 10 / 3 caps. */
export async function countDueMissedReviews(params: {
  userId: string;
  fieldId: string;
  now?: Date;
}): Promise<number> {
  const plan = await planDueSet({
    userId: params.userId,
    fieldId: params.fieldId,
    now: params.now ?? new Date(),
  });
  return plan.picks.length;
}

/**
 * Questions for today's missed-question review. A retired item is pointed at a
 * servable same-topic sibling before the ids are returned, so the answer updates
 * the same schedule row.
 */
export async function loadDueMissedReviewIds(params: {
  userId: string;
  fieldId: string;
  now?: Date;
}): Promise<string[]> {
  const plan = await planDueSet({
    userId: params.userId,
    fieldId: params.fieldId,
    now: params.now ?? new Date(),
  });
  const serveIds: string[] = [];
  for (const pick of plan.picks) {
    if (pick.serveId !== pick.scheduleItemId) {
      const fieldId = plan.fieldByItem.get(pick.scheduleItemId);
      if (!fieldId) continue;
      try {
        await prisma.missedItemReview.update({
          where: {
            userId_fieldId_itemId: {
              userId: params.userId,
              fieldId,
              itemId: pick.scheduleItemId,
            },
          },
          data: { itemId: pick.serveId },
        });
      } catch (error) {
        console.warn("[missed-item-review] sibling swap skipped", error);
        continue;
      }
    }
    serveIds.push(pick.serveId);
  }
  return serveIds;
}

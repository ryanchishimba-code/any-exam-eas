/**
 * Board-agnostic schedule for missed questions.
 *
 * A miss is due after 1 day. A correct answer on that due review moves it to
 * 3 days, then to 7 days, then clears it. A correct answer in the same sitting,
 * or before the item is due, leaves the stage where it is. A new miss starts
 * the schedule over at 1 day.
 *
 * No board name belongs in this file. Callers pass a field id and a topic key.
 */

export const MISSED_REVIEW_INTERVAL_DAYS = [1, 3, 7] as const;

export const MISSED_REVIEW_SET_LIMIT = 10;

export const MISSED_REVIEW_TOPIC_CAP = 3;

/**
 * Due rows read before the set cap and the topic cap.
 * Large enough that one topic cannot crowd every other due topic out of the read.
 */
export const MISSED_REVIEW_DUE_SCAN_LIMIT = 200;

const DAY_MS = 24 * 60 * 60 * 1000;

const UNLABELED_TOPIC = "\0";

const BLOCKED_TOPIC_KEYS = new Set(["", "mixed", "__mixed__"]);

export type MissedReviewStage = 0 | 1 | 2;

export type MissedReviewState = {
  itemId: string;
  topicKey: string | null;
  stage: MissedReviewStage;
  nextDue: Date;
  lastSessionId: string | null;
  clearedAt: Date | null;
  lastMissAt: Date | null;
  lastReviewAt: Date | null;
};

export type MissedReviewEvent = {
  itemId: string;
  correct: boolean;
  at: Date;
  sessionId?: string | null;
  topicKey?: string | null;
};

export type ServeGateInput = {
  active: boolean;
  qaPassed: boolean;
  /** True when the row passes studentEligibleAndSql / assessStudentEligibility. */
  studentEligible: boolean;
};

export type DueReviewCandidate = {
  itemId: string;
  topicKey: string | null;
  nextDue: Date;
  servable: boolean;
};

export type DueReviewPick = {
  /** Question the student will see. */
  serveId: string;
  /** Schedule row this answer updates. Equals serveId when the item is still servable. */
  scheduleItemId: string;
  topicKey: string | null;
};

export function addReviewDays(at: Date, days: number): Date {
  return new Date(at.getTime() + days * DAY_MS);
}

export function intervalDaysForStage(stage: MissedReviewStage): number {
  return MISSED_REVIEW_INTERVAL_DAYS[stage];
}

/** Most specific topic on the row. Blank and mixed labels are not topics. */
export function missedReviewTopicKey(input: {
  blueprintTopic?: string | null;
  topicCategory?: string | null;
  subjectId?: string | null;
}): string | null {
  for (const value of [input.blueprintTopic, input.topicCategory, input.subjectId]) {
    const text = value?.trim() ?? "";
    if (!text || BLOCKED_TOPIC_KEYS.has(text.toLowerCase())) continue;
    return text;
  }
  return null;
}

/** active, qaPassed, and the student-eligibility predicate. All three are required. */
export function passesServeGate(input: ServeGateInput): boolean {
  return input.active === true && input.qaPassed === true && input.studentEligible === true;
}

export function isMissedReviewDue(state: MissedReviewState, now: Date): boolean {
  return state.clearedAt == null && state.nextDue.getTime() <= now.getTime();
}

/** Open schedule rows stay in Review incorrect. A cleared row has left it. */
export function staysInReviewIncorrect(state: MissedReviewState | null): boolean {
  return state != null && state.clearedAt == null;
}

function cleanSession(sessionId: string | null | undefined): string | null {
  const value = sessionId?.trim() ?? "";
  return value.length > 0 ? value : null;
}

function cleanTopic(topicKey: string | null | undefined): string | null {
  const value = topicKey?.trim() ?? "";
  if (!value || BLOCKED_TOPIC_KEYS.has(value.toLowerCase())) return null;
  return value;
}

function sameSitting(state: MissedReviewState, sessionId: string | null): boolean {
  return state.lastSessionId != null && sessionId != null && state.lastSessionId === sessionId;
}

function isStage(value: number): value is MissedReviewStage {
  return value === 0 || value === 1 || value === 2;
}

/**
 * Next schedule state. A correct answer with no open miss returns the current
 * state unchanged (null when the student has never missed the item).
 */
export function applyMissedReviewEvent(
  current: MissedReviewState | null,
  event: MissedReviewEvent
): MissedReviewState | null {
  const sessionId = cleanSession(event.sessionId);
  const topicKey = cleanTopic(event.topicKey) ?? current?.topicKey ?? null;
  const at = event.at;

  if (!event.correct) {
    return {
      itemId: event.itemId,
      topicKey,
      stage: 0,
      nextDue: addReviewDays(at, MISSED_REVIEW_INTERVAL_DAYS[0]),
      lastSessionId: sessionId,
      clearedAt: null,
      lastMissAt: at,
      lastReviewAt: current?.lastReviewAt ?? null,
    };
  }

  if (!current || current.clearedAt != null) return current;
  if (sameSitting(current, sessionId)) return current;
  if (at.getTime() < current.nextDue.getTime()) return current;

  const reviewed: MissedReviewState = {
    ...current,
    topicKey,
    lastSessionId: sessionId,
    lastReviewAt: at,
  };

  const lastStage = MISSED_REVIEW_INTERVAL_DAYS.length - 1;
  if (current.stage >= lastStage) {
    return { ...reviewed, clearedAt: at };
  }

  const nextStage = current.stage + 1;
  if (!isStage(nextStage)) return { ...reviewed, clearedAt: at };
  return {
    ...reviewed,
    stage: nextStage,
    nextDue: addReviewDays(at, MISSED_REVIEW_INTERVAL_DAYS[nextStage]),
    clearedAt: null,
  };
}

function topicBucket(topicKey: string | null): string {
  return topicKey ?? UNLABELED_TOPIC;
}

/**
 * Soonest due items, at most {@link MISSED_REVIEW_SET_LIMIT}, at most
 * {@link MISSED_REVIEW_TOPIC_CAP} from one topic. An item that fails the
 * serve gate is replaced by the next unused servable sibling in that topic.
 * Items that are not due are ignored.
 */
export function chooseDueReviewSet(input: {
  due: readonly DueReviewCandidate[];
  siblingsByTopic: ReadonlyMap<string, readonly string[]>;
  now: Date;
  limit?: number;
  maxPerTopic?: number;
}): DueReviewPick[] {
  const limit = input.limit ?? MISSED_REVIEW_SET_LIMIT;
  const maxPerTopic = input.maxPerTopic ?? MISSED_REVIEW_TOPIC_CAP;
  const ordered = input.due
    .filter((row) => row.nextDue.getTime() <= input.now.getTime())
    .slice()
    .sort((a, b) => {
      const byDue = a.nextDue.getTime() - b.nextDue.getTime();
      if (byDue !== 0) return byDue;
      return a.itemId.localeCompare(b.itemId);
    });

  const reserved = new Set(ordered.filter((row) => row.servable).map((row) => row.itemId));
  const siblingCursor = new Map<string, number>();
  const topicCounts = new Map<string, number>();
  const chosen = new Set<string>();
  const picks: DueReviewPick[] = [];

  const takeSibling = (topicKey: string | null): string | null => {
    if (!topicKey) return null;
    const pool = input.siblingsByTopic.get(topicKey) ?? [];
    let index = siblingCursor.get(topicKey) ?? 0;
    while (index < pool.length) {
      const id = pool[index]!;
      index += 1;
      siblingCursor.set(topicKey, index);
      if (!id || reserved.has(id) || chosen.has(id)) continue;
      return id;
    }
    siblingCursor.set(topicKey, index);
    return null;
  };

  for (const row of ordered) {
    if (picks.length >= limit) break;
    const bucket = topicBucket(row.topicKey);
    if ((topicCounts.get(bucket) ?? 0) >= maxPerTopic) continue;

    const serveId = row.servable ? row.itemId : takeSibling(row.topicKey);
    if (!serveId || chosen.has(serveId)) continue;

    chosen.add(serveId);
    topicCounts.set(bucket, (topicCounts.get(bucket) ?? 0) + 1);
    picks.push({
      serveId,
      scheduleItemId: row.itemId,
      topicKey: row.topicKey,
    });
  }

  return picks;
}

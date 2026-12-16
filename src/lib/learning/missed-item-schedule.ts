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

import { bankRowMatchesPracticeField } from "@/lib/edtech/exam-item-scope";

export const MISSED_REVIEW_INTERVAL_DAYS = [1, 3, 7] as const;

export const MISSED_REVIEW_SET_LIMIT = 10;

export const MISSED_REVIEW_TOPIC_CAP = 3;

/** Soonest rows kept per topic before the serve cap. Leaves room for a sibling swap. */
export const MISSED_REVIEW_TOPIC_SCAN = 12;

/** Soonest rows kept when the item has no topic. Each of these is its own cap bucket. */
export const MISSED_REVIEW_UNTOPICED_SCAN = MISSED_REVIEW_SET_LIMIT;

/** Sibling rows read for one topic before the serve filter. */
export const MISSED_REVIEW_SIBLING_CANDIDATES = 40;

/**
 * Length of one schedule day.
 * "hours" is {@link MISSED_REVIEW_DAY_MS} (24 hours).
 * "calendar" is the next calendar day via {@link addCalendarDays}.
 * Changing this constant is the whole switch.
 */
export const MISSED_REVIEW_DAY_LENGTH: "hours" | "calendar" = "hours";

export const MISSED_REVIEW_DAY_MS = 24 * 60 * 60 * 1000;

export const MISSED_QUESTIONS_CARD_LINE =
  "Questions you missed come back after 1 day, then 3, then 7. Up to 10 a day.";

export const DUE_REVIEW_ADVANCE_LINE =
  "Answer correctly to push this question further out: 3 days, then 7.";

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
  /** Published clinical items stay on the clinical branch. They are not swapped for a bank row. */
  clinical?: boolean;
};

export type DueScanRow = {
  itemId: string;
  topicKey: string | null;
  nextDue: Date;
};

export type ClassifiedDueItem = {
  itemId: string;
  topicKey: string | null;
  nextDue: Date;
  active?: boolean;
  qaPassed?: boolean;
  fieldId?: string | null;
  stepLevel?: string | null;
  studentEligible?: boolean;
  publishedClinical?: boolean;
  clinicalTopic?: string | null;
};

export type DueReviewPick = {
  /** Question the student will see. */
  serveId: string;
  /** Schedule row this answer updates. Equals serveId when the item is still servable. */
  scheduleItemId: string;
  topicKey: string | null;
};

function zonedParts(at: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const bag = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((part) => [part.type, part.value])
  );
  const hour = Number(bag.hour);
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour: hour === 24 ? 0 : hour,
    minute: Number(bag.minute),
    second: Number(bag.second),
  };
}

/** Move a wall-clock time by whole calendar days in `timeZone`. */
export function addCalendarDays(at: Date, days: number, timeZone = "UTC"): Date {
  const wall = zonedParts(at, timeZone);
  const shifted = new Date(Date.UTC(wall.year, wall.month - 1, wall.day + days));
  const target = {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: wall.hour,
    minute: wall.minute,
    second: wall.second,
  };
  let guess = Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute, target.second);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const got = zonedParts(new Date(guess), timeZone);
    const delta =
      Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute, target.second) -
      Date.UTC(got.year, got.month - 1, got.day, got.hour, got.minute, got.second);
    if (delta === 0) return new Date(guess);
    guess += delta;
  }
  return new Date(guess);
}

export function addReviewDays(at: Date, days: number, timeZone = "UTC"): Date {
  if (MISSED_REVIEW_DAY_LENGTH === "calendar") return addCalendarDays(at, days, timeZone);
  return new Date(at.getTime() + days * MISSED_REVIEW_DAY_MS);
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
  if (!sessionId || !state.lastSessionId) return true;
  return state.lastSessionId === sessionId;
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

function topicBucket(row: Pick<DueReviewCandidate, "itemId" | "topicKey">): string {
  const topic = row.topicKey?.trim();
  if (topic) return `topic:${topic}`;
  return `item:${row.itemId}`;
}

/**
 * Keep the soonest rows of every topic. Untopiced rows share a scan window,
 * then each one is its own cap bucket in {@link chooseDueReviewSet}.
 */
export function selectDueReviewRows<T extends DueScanRow>(
  rows: readonly T[],
  options?: { perTopic?: number; untopiced?: number }
): T[] {
  const perTopic = options?.perTopic ?? MISSED_REVIEW_TOPIC_SCAN;
  const untopiced = options?.untopiced ?? MISSED_REVIEW_UNTOPICED_SCAN;
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = row.topicKey?.trim() || "";
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  const kept: T[] = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => a.nextDue.getTime() - b.nextDue.getTime() || a.itemId.localeCompare(b.itemId));
    kept.push(...list.slice(0, key ? perTopic : untopiced));
  }
  kept.sort((a, b) => a.nextDue.getTime() - b.nextDue.getTime() || a.itemId.localeCompare(b.itemId));
  return kept;
}

/** Bank row or published clinical key, classified for the due set. */
export function classifyDueItem(facts: ClassifiedDueItem, practiceFieldId: string): DueReviewCandidate {
  const clinical = facts.itemId.startsWith("ngn:");
  if (clinical) {
    return {
      itemId: facts.itemId,
      topicKey: facts.topicKey ?? facts.clinicalTopic ?? null,
      nextDue: facts.nextDue,
      servable: facts.publishedClinical === true,
      clinical: true,
    };
  }
  const inField = bankRowMatchesPracticeField(
    { fieldId: facts.fieldId, stepLevel: facts.stepLevel },
    practiceFieldId
  );
  return {
    itemId: facts.itemId,
    topicKey: facts.topicKey,
    nextDue: facts.nextDue,
    servable:
      inField &&
      passesServeGate({
        active: facts.active === true,
        qaPassed: facts.qaPassed === true,
        studentEligible: facts.studentEligible === true,
      }),
    clinical: false,
  };
}

/** Answers that were saved. A student who leaves early does not commit the rest. */
export function picksCommittedOnSave(
  picks: readonly DueReviewPick[],
  savedServeIds: ReadonlySet<string>
): DueReviewPick[] {
  return picks.filter((pick) => savedServeIds.has(pick.serveId));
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
    const bucket = topicBucket(row);
    if ((topicCounts.get(bucket) ?? 0) >= maxPerTopic) continue;

    const serveId = row.servable ? row.itemId : row.clinical ? null : takeSibling(row.topicKey);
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

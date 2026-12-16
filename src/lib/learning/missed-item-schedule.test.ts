import { describe, expect, it } from "vitest";
import { remediationProgressPct } from "./practice-measure";
import {
  applyMissedReviewEvent,
  chooseDueReviewSet,
  isMissedReviewDue,
  MISSED_REVIEW_INTERVAL_DAYS,
  MISSED_REVIEW_SET_LIMIT,
  MISSED_REVIEW_TOPIC_CAP,
  missedReviewTopicKey,
  passesServeGate,
  staysInReviewIncorrect,
  type MissedReviewState,
} from "./missed-item-schedule";

const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date("2026-12-16T15:00:00.000Z");

function miss(itemId: string, at: Date, sessionId: string, topicKey: string | null = "sepsis"): MissedReviewState {
  const next = applyMissedReviewEvent(null, {
    itemId,
    correct: false,
    at,
    sessionId,
    topicKey,
  });
  if (!next) throw new Error("a miss opens a schedule row");
  return next;
}

function review(
  state: MissedReviewState,
  at: Date,
  sessionId: string
): MissedReviewState | null {
  return applyMissedReviewEvent(state, {
    itemId: state.itemId,
    correct: true,
    at,
    sessionId,
    topicKey: state.topicKey,
  });
}

describe("missed question schedule", () => {
  it("keeps the 1, 3, and 7 day intervals in one place", () => {
    expect(MISSED_REVIEW_INTERVAL_DAYS).toEqual([1, 3, 7]);
    expect(MISSED_REVIEW_SET_LIMIT).toBe(10);
    expect(MISSED_REVIEW_TOPIC_CAP).toBe(3);
  });

  it("does not bring a miss back until one day later", () => {
    const state = miss("item-a", T0, "sitting-1");
    expect(state.stage).toBe(0);
    expect(state.nextDue.toISOString()).toBe(new Date(T0.getTime() + DAY).toISOString());
    expect(isMissedReviewDue(state, new Date(T0.getTime() + DAY - 1))).toBe(false);
    expect(isMissedReviewDue(state, new Date(T0.getTime() + DAY))).toBe(true);
    expect(staysInReviewIncorrect(state)).toBe(true);
  });

  it("moves a due correct from 1 day to 3 days, then 7 days, then clears Review incorrect", () => {
    const opened = miss("item-a", T0, "sitting-1");
    const firstAt = opened.nextDue;
    const afterFirst = review(opened, firstAt, "sitting-2");
    expect(afterFirst?.stage).toBe(1);
    expect(afterFirst?.nextDue.toISOString()).toBe(new Date(firstAt.getTime() + 3 * DAY).toISOString());
    expect(staysInReviewIncorrect(afterFirst)).toBe(true);

    const secondAt = afterFirst!.nextDue;
    const afterSecond = review(afterFirst!, secondAt, "sitting-3");
    expect(afterSecond?.stage).toBe(2);
    expect(afterSecond?.nextDue.toISOString()).toBe(new Date(secondAt.getTime() + 7 * DAY).toISOString());
    expect(staysInReviewIncorrect(afterSecond)).toBe(true);

    const cleared = review(afterSecond!, afterSecond!.nextDue, "sitting-4");
    expect(cleared?.clearedAt?.toISOString()).toBe(afterSecond!.nextDue.toISOString());
    expect(staysInReviewIncorrect(cleared)).toBe(false);
    expect(isMissedReviewDue(cleared!, cleared!.clearedAt!)).toBe(false);
  });

  it("leaves the stage unchanged when the correct answer is in the same sitting", () => {
    const opened = miss("item-a", T0, "sitting-1");
    const immediate = review(opened, new Date(T0.getTime() + 60_000), "sitting-1");
    expect(immediate).toEqual(opened);

    const dueSameSitting = review(opened, opened.nextDue, "sitting-1");
    expect(dueSameSitting).toEqual(opened);
    expect(staysInReviewIncorrect(dueSameSitting)).toBe(true);
  });

  it("does not advance a correct answer that arrives before the review is due", () => {
    const opened = miss("item-a", T0, "sitting-1");
    const early = review(opened, new Date(opened.nextDue.getTime() - 1), "sitting-2");
    expect(early).toEqual(opened);
  });

  it("sends a new miss after a 3-day success back to the 1-day stage", () => {
    const opened = miss("item-a", T0, "sitting-1");
    const afterFirst = review(opened, opened.nextDue, "sitting-2");
    expect(afterFirst?.stage).toBe(1);
    const missAt = new Date(afterFirst!.nextDue.getTime() - DAY);
    const reopened = applyMissedReviewEvent(afterFirst, {
      itemId: "item-a",
      correct: false,
      at: missAt,
      sessionId: "sitting-3",
      topicKey: "sepsis",
    });
    expect(reopened?.stage).toBe(0);
    expect(reopened?.clearedAt).toBeNull();
    expect(reopened?.nextDue.toISOString()).toBe(new Date(missAt.getTime() + DAY).toISOString());
    expect(isMissedReviewDue(reopened!, missAt)).toBe(false);
  });

  it("reopens a cleared item when the student misses it again", () => {
    let state = miss("item-a", T0, "sitting-1");
    state = review(state, state.nextDue, "sitting-2")!;
    state = review(state, state.nextDue, "sitting-3")!;
    state = review(state, state.nextDue, "sitting-4")!;
    expect(staysInReviewIncorrect(state)).toBe(false);
    const again = applyMissedReviewEvent(state, {
      itemId: "item-a",
      correct: false,
      at: new Date("2026-12-28T15:00:00.000Z"),
      sessionId: "sitting-5",
      topicKey: "sepsis",
    });
    expect(again?.stage).toBe(0);
    expect(staysInReviewIncorrect(again)).toBe(true);
  });

  it("does not open a schedule row for a correct answer the student never missed", () => {
    expect(
      applyMissedReviewEvent(null, {
        itemId: "item-a",
        correct: true,
        at: T0,
        sessionId: "sitting-1",
      })
    ).toBeNull();
  });

  it("does not let a second correct in the review sitting skip a stage", () => {
    const opened = miss("item-a", T0, "sitting-1");
    const once = review(opened, opened.nextDue, "sitting-2");
    const twice = review(once!, new Date(once!.nextDue.getTime() + 1000), "sitting-2");
    expect(twice).toEqual(once);
  });
});

describe("due review set", () => {
  function due(itemId: string, topicKey: string | null, hours: number, servable = true) {
    return {
      itemId,
      topicKey,
      nextDue: new Date(T0.getTime() + hours * 60 * 60 * 1000),
      servable,
    };
  }

  it("caps the set at 10 and a topic at 3, soonest first", () => {
    const rows = Array.from({ length: 12 }, (_, index) =>
      due(`item-${index}`, `topic-${index}`, index)
    );
    rows.push(due("extra-a", "topic-0", 0.5));
    rows.push(due("extra-b", "topic-0", 0.6));
    rows.push(due("extra-c", "topic-0", 0.7));
    const picks = chooseDueReviewSet({
      due: rows,
      siblingsByTopic: new Map(),
      now: new Date(T0.getTime() + 20 * 60 * 60 * 1000),
    });
    expect(picks).toHaveLength(MISSED_REVIEW_SET_LIMIT);
    expect(picks.filter((pick) => pick.topicKey === "topic-0")).toHaveLength(MISSED_REVIEW_TOPIC_CAP);
    expect(picks.map((pick) => pick.serveId).slice(0, 3)).toEqual(["item-0", "extra-a", "extra-b"]);
    expect(picks.every((pick) => pick.serveId === pick.scheduleItemId)).toBe(true);
  });

  it("leaves items that are not due yet out of the set", () => {
    const picks = chooseDueReviewSet({
      due: [due("later", "sepsis", 48), due("now", "fluids", 0)],
      siblingsByTopic: new Map(),
      now: new Date(T0.getTime() + 24 * 60 * 60 * 1000),
    });
    expect(picks.map((pick) => pick.serveId)).toEqual(["now"]);
  });

  it("swaps a retired item for a servable same-topic sibling and drops a topic with none", () => {
    const picks = chooseDueReviewSet({
      due: [
        due("retired", "sepsis", 0, false),
        due("also-retired", "fluids", 1, false),
        due("live", "cardiac", 2, true),
      ],
      siblingsByTopic: new Map([
        ["sepsis", ["sibling-sepsis", "spare-sepsis"]],
        ["fluids", []],
      ]),
      now: new Date(T0.getTime() + DAY),
    });
    expect(picks).toEqual([
      { serveId: "sibling-sepsis", scheduleItemId: "retired", topicKey: "sepsis" },
      { serveId: "live", scheduleItemId: "live", topicKey: "cardiac" },
    ]);
  });

  it("does not serve an unservable id or reuse one sibling for two misses", () => {
    const picks = chooseDueReviewSet({
      due: [due("old-a", "sepsis", 0, false), due("old-b", "sepsis", 1, false)],
      siblingsByTopic: new Map([["sepsis", ["only-sibling"]]]),
      now: new Date(T0.getTime() + DAY),
    });
    expect(picks).toEqual([
      { serveId: "only-sibling", scheduleItemId: "old-a", topicKey: "sepsis" },
    ]);
    expect(picks.every((pick) => pick.serveId !== "old-a" && pick.serveId !== "old-b")).toBe(true);
  });

  it("will not use a still-servable due item as someone else's sibling", () => {
    const picks = chooseDueReviewSet({
      due: [due("retired", "sepsis", 0, false), due("live", "sepsis", 1, true)],
      siblingsByTopic: new Map([["sepsis", ["live", "fresh"]]]),
      now: new Date(T0.getTime() + DAY),
    });
    expect(picks.map((pick) => pick.serveId)).toEqual(["fresh", "live"]);
  });
});

describe("serve gate", () => {
  it("requires active, qaPassed, and student eligibility together", () => {
    expect(passesServeGate({ active: true, qaPassed: true, studentEligible: true })).toBe(true);
    expect(passesServeGate({ active: false, qaPassed: true, studentEligible: true })).toBe(false);
    expect(passesServeGate({ active: true, qaPassed: false, studentEligible: true })).toBe(false);
    expect(passesServeGate({ active: true, qaPassed: true, studentEligible: false })).toBe(false);
  });

  it("prefers the blueprint topic, then the category, then the subject", () => {
    expect(
      missedReviewTopicKey({
        blueprintTopic: "sepsis",
        topicCategory: "med-surg",
        subjectId: "adult",
      })
    ).toBe("sepsis");
    expect(missedReviewTopicKey({ blueprintTopic: "  ", topicCategory: "fluids" })).toBe("fluids");
    expect(missedReviewTopicKey({ subjectId: "__mixed__" })).toBeNull();
    expect(missedReviewTopicKey({})).toBeNull();
  });
});

describe("practice goals", () => {
  it("still reads the open-miss count and ignores this schedule", () => {
    const before = remediationProgressPct(40, 8);
    const afterClear = remediationProgressPct(40, 8);
    expect(afterClear).toBe(before);
    expect(remediationProgressPct(40, 4)).toBeGreaterThan(before);
  });
});

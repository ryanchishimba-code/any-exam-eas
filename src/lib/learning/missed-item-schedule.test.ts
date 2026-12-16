import { describe, expect, it } from "vitest";
import { draftsFromSession } from "./session-attempt-plan";
import { bankFieldIdsForPractice } from "@/lib/edtech/exam-item-scope";
import { USMLE_FIELD_IDS } from "@/lib/exam-prep/usmle/steps";
import { EXAM_FIELD_IDS } from "@/lib/subjects/field-ids";
import { remediationProgressPct } from "./practice-measure";
import {
  addCalendarDays,
  deliveredSwapPicks,
  servedLinkMatches,
  addReviewDays,
  applyMissedReviewEvent,
  chooseDueReviewSet,
  DUE_REVIEW_ADVANCE_LINE,
  isMissedReviewDue,
  MISSED_REVIEW_DAY_LENGTH,
  MISSED_REVIEW_FALLBACK_TIME_ZONE,
  MISSED_REVIEW_INTERVAL_DAYS,
  MISSED_REVIEW_MIN_GAP_MS,
  MISSED_REVIEW_SET_LIMIT,
  MISSED_REVIEW_TOPIC_CAP,
  missedReviewTopicKey,
  passesServeGate,
  picksCommittedOnSave,
  resolveMissedReviewTimeZone,
  selectDueReviewRows,
  staysInReviewIncorrect,
  type MissedReviewState,
} from "./missed-item-schedule";
import { classifyDueItem } from "./missed-item-classify";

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

  it("does not bring a miss back until the next local midnight", () => {
    const state = miss("item-a", T0, "sitting-1");
    expect(state.stage).toBe(0);
    expect(state.nextDue.toISOString()).toBe("2026-12-17T06:00:00.000Z");
    expect(isMissedReviewDue(state, new Date(state.nextDue.getTime() - 1))).toBe(false);
    expect(isMissedReviewDue(state, state.nextDue)).toBe(true);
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

  it("treats a missing session id as the same sitting", () => {
    const opened = miss("item-a", T0, "sitting-1");
    const noSession = applyMissedReviewEvent(opened, {
      itemId: "item-a",
      correct: true,
      at: opened.nextDue,
      sessionId: null,
      topicKey: "sepsis",
    });
    expect(noSession).toEqual(opened);

    const untracked = miss("item-b", T0, "");
    expect(untracked.lastSessionId).toBeNull();
    const later = applyMissedReviewEvent(untracked, {
      itemId: "item-b",
      correct: true,
      at: untracked.nextDue,
      sessionId: "sitting-2",
      topicKey: "sepsis",
    });
    expect(later?.stage).toBe(1);
    expect(later?.lastSessionId).toBe("sitting-2");
  });

  it("advances a CAT miss on a later sitting once it is due", () => {
    const opened = applyMissedReviewEvent(null, {
      itemId: "cat-item",
      correct: false,
      at: T0,
      sessionId: "cat-sitting",
      topicKey: "sepsis",
    });
    const sameMock = applyMissedReviewEvent(opened, {
      itemId: "cat-item",
      correct: true,
      at: opened!.nextDue,
      sessionId: "cat-sitting",
      topicKey: "sepsis",
    });
    expect(sameMock).toEqual(opened);

    const untracked = miss("cat-old", T0, "");
    const nextMock = applyMissedReviewEvent(untracked, {
      itemId: "cat-old",
      correct: true,
      at: untracked.nextDue,
      sessionId: "cat-sitting-2",
      topicKey: "sepsis",
    });
    expect(nextMock?.stage).toBe(1);
    const early = applyMissedReviewEvent(untracked, {
      itemId: "cat-old",
      correct: true,
      at: new Date(untracked.nextDue.getTime() - 1),
      sessionId: "cat-sitting-2",
      topicKey: "sepsis",
    });
    expect(early).toEqual(untracked);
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

describe("clinical and step scope", () => {
  const dueAt = new Date(T0.getTime() + DAY);

  it("keeps a published NGN miss on the clinical branch and does not swap it", () => {
    const ngn = classifyDueItem(
      {
        itemId: "ngn:airway:v2",
        topicKey: null,
        nextDue: dueAt,
        publishedClinical: true,
        clinicalTopic: "management-of-care",
      },
      "nursing"
    );
    const retired = classifyDueItem(
      {
        itemId: "ngn:retired:v1",
        topicKey: "sepsis",
        nextDue: dueAt,
        publishedClinical: false,
      },
      "nursing"
    );
    const bank = classifyDueItem(
      {
        itemId: "bank-1",
        topicKey: "fluids",
        nextDue: dueAt,
        active: true,
        qaPassed: true,
        fieldId: "nursing",
        studentEligible: true,
      },
      "nursing"
    );
    expect(ngn).toMatchObject({ servable: true, clinical: true, topicKey: "management-of-care" });
    expect(retired).toMatchObject({ servable: false, clinical: true });
    const picks = chooseDueReviewSet({
      due: [ngn, retired, bank],
      siblingsByTopic: new Map([["sepsis", ["bank-sibling"]]]),
      now: dueAt,
    });
    expect(picks.map((pick) => pick.serveId).sort()).toEqual(["bank-1", "ngn:airway:v2"]);
    expect(picks.every((pick) => pick.serveId === pick.scheduleItemId)).toBe(true);

    const swapped = chooseDueReviewSet({
      due: [retired],
      siblingsByTopic: new Map([["sepsis", ["bank-sibling"]]]),
      clinicalSiblingsByTopic: new Map([["sepsis", ["ngn:live:v3"]]]),
      now: dueAt,
    });
    expect(swapped).toEqual([
      { serveId: "ngn:live:v3", scheduleItemId: "ngn:retired:v1", topicKey: "sepsis" },
    ]);
    expect(
      chooseDueReviewSet({
        due: [retired],
        siblingsByTopic: new Map([["sepsis", ["bank-sibling"]]]),
        now: dueAt,
      })
    ).toEqual([]);
  });

  it("serves a Step 3 row stored on the step 2 field when stepLevel is step3", () => {
    expect(bankFieldIdsForPractice("usmle-step-3")).toContain("usmle-step-2");
    const step3 = classifyDueItem(
      {
        itemId: "step3-row",
        topicKey: "ethics",
        nextDue: dueAt,
        active: true,
        qaPassed: true,
        fieldId: "usmle-step-2",
        stepLevel: "step3",
        studentEligible: true,
      },
      "usmle-step-3"
    );
    const notStep3 = classifyDueItem(
      {
        itemId: "step2-row",
        topicKey: "ethics",
        nextDue: dueAt,
        active: true,
        qaPassed: true,
        fieldId: "usmle-step-2",
        stepLevel: "step2",
        studentEligible: true,
      },
      "usmle-step-3"
    );
    expect(step3.servable).toBe(true);
    expect(notStep3.servable).toBe(false);
  });
});

describe("topic scan", () => {
  it("does not let one topic crowd the others out, and gives each untopiced item its own bucket", () => {
    const crowded = Array.from({ length: 30 }, (_, index) => ({
      itemId: `crowd-${index}`,
      topicKey: "sepsis",
      nextDue: new Date(T0.getTime() + index * 1000),
    }));
    const other = {
      itemId: "fluids-1",
      topicKey: "fluids",
      nextDue: new Date(T0.getTime() + 60_000),
    };
    const untopiced = Array.from({ length: 4 }, (_, index) => ({
      itemId: `plain-${index}`,
      topicKey: null,
      nextDue: new Date(T0.getTime() + index * 1000),
    }));
    const scanned = selectDueReviewRows([...crowded, other, ...untopiced]);
    expect(scanned.filter((row) => row.topicKey === "sepsis")).toHaveLength(12);
    expect(scanned.some((row) => row.itemId === "fluids-1")).toBe(true);
    expect(scanned.filter((row) => row.topicKey == null)).toHaveLength(4);

    const picks = chooseDueReviewSet({
      due: scanned.map((row) => ({ ...row, servable: true })),
      siblingsByTopic: new Map(),
      now: new Date(T0.getTime() + DAY),
    });
    expect(picks.filter((pick) => pick.topicKey === "sepsis")).toHaveLength(3);
    expect(picks.filter((pick) => pick.topicKey == null)).toHaveLength(4);
    expect(picks.some((pick) => pick.serveId === "fluids-1")).toBe(true);
  });
});

describe("leaving a due review early", () => {
  it("commits only the answers that were saved", () => {
    const picks = [
      { serveId: "sib", scheduleItemId: "retired", topicKey: "sepsis" },
      { serveId: "ngn:airway:v2", scheduleItemId: "ngn:airway:v2", topicKey: "airway" },
      { serveId: "later", scheduleItemId: "later", topicKey: "fluids" },
    ];
    const drafts = draftsFromSession(
      { answers: { "1": { revealed: true, correct: true, selected: ["Hold the dose"] } } },
      [
        { id: "1", bankItemId: "sib", stem: "Dose?" },
        { id: "2", bankItemId: "ngn:airway:v2", stem: "Airway?" },
        { id: "3", bankItemId: "later", stem: "Fluids?" },
      ]
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ bankItemId: "sib" });
    expect(drafts[0]).not.toHaveProperty("reviewScheduleItemId");
    expect(picksCommittedOnSave(picks, new Set(drafts.map((draft) => draft.bankItemId ?? ""))).map(
      (pick) => pick.scheduleItemId
    )).toEqual(["retired"]);
  });
});

describe("every board", () => {
  it("records a miss on the same 1, 3, and 7 day clock for every practice field", () => {
    const fields = [...new Set([...EXAM_FIELD_IDS, ...USMLE_FIELD_IDS])];
    expect(fields.length).toBeGreaterThanOrEqual(8);
    for (const fieldId of fields) {
      const state = applyMissedReviewEvent(null, {
        itemId: `${fieldId}-item`,
        correct: false,
        at: T0,
        sessionId: "sitting-1",
        topicKey: "shared-topic",
      });
      expect(state?.stage).toBe(0);
      expect(state?.nextDue.toISOString()).toBe("2026-12-17T06:00:00.000Z");
      expect(fieldId.trim().length).toBeGreaterThan(0);
    }
    expect(MISSED_REVIEW_DAY_LENGTH).toBe("calendar");
    expect(addReviewDays(T0, 1).toISOString()).toBe("2026-12-17T06:00:00.000Z");
    expect(addCalendarDays(T0, 1, "UTC").toISOString()).toBe("2026-12-17T15:00:00.000Z");
    expect(DUE_REVIEW_ADVANCE_LINE).toContain("3 days, then 7");
  });
});

describe("calendar days", () => {
  it("gives a 9 AM miss the next calendar day and an 11:59 PM miss the day after", () => {
    expect(MISSED_REVIEW_MIN_GAP_MS).toBe(12 * 60 * 60 * 1000);
    const morning = new Date("2026-12-16T15:00:00.000Z");
    const morningDue = applyMissedReviewEvent(null, {
      itemId: "morning",
      correct: false,
      at: morning,
      sessionId: "sitting-1",
      topicKey: "sepsis",
      timeZone: "America/Chicago",
    });
    expect(morningDue?.nextDue.toISOString()).toBe("2026-12-17T06:00:00.000Z");
    expect(morningDue && morningDue.nextDue.getTime() - morning.getTime()).toBeGreaterThanOrEqual(
      MISSED_REVIEW_MIN_GAP_MS
    );

    const late = new Date("2026-12-17T04:59:00.000Z");
    const lateDue = applyMissedReviewEvent(null, {
      itemId: "late",
      correct: false,
      at: late,
      sessionId: "sitting-1",
      topicKey: "sepsis",
      timeZone: "America/New_York",
    });
    expect(lateDue?.nextDue.toISOString()).toBe("2026-12-18T05:00:00.000Z");
    expect(lateDue && lateDue.nextDue.getTime() - late.getTime()).toBeGreaterThanOrEqual(
      MISSED_REVIEW_MIN_GAP_MS
    );
    expect(isMissedReviewDue(lateDue!, late)).toBe(false);
  });

  it("keeps 3 and 7 as local midnights across the spring-forward and fall-back", () => {
    const spring = new Date("2026-03-08T05:59:00.000Z");
    expect(addReviewDays(spring, 1, "America/Chicago").toISOString()).toBe("2026-03-09T05:00:00.000Z");
    expect(addReviewDays(spring, 3, "America/Chicago").toISOString()).toBe("2026-03-10T05:00:00.000Z");
    expect(addReviewDays(spring, 7, "America/Chicago").toISOString()).toBe("2026-03-14T05:00:00.000Z");

    const fall = new Date("2026-11-01T03:59:00.000Z");
    expect(addReviewDays(fall, 1, "America/New_York").toISOString()).toBe("2026-11-02T05:00:00.000Z");
    expect(addReviewDays(fall, 3, "America/New_York").toISOString()).toBe("2026-11-03T05:00:00.000Z");
    expect(addReviewDays(fall, 7, "America/New_York").toISOString()).toBe("2026-11-07T05:00:00.000Z");
  });

  it("starts a skipped midnight at the first valid time, then applies the 12-hour gap", () => {
    const zones = [
      {
        zone: "America/Santiago",
        morning: "2026-09-05T13:00:00.000Z",
        morningDue: "2026-09-06T04:00:00.000Z",
        late: "2026-09-06T03:59:00.000Z",
        lateDue: "2026-09-07T03:00:00.000Z",
      },
      {
        zone: "America/Havana",
        morning: "2026-03-07T14:00:00.000Z",
        morningDue: "2026-03-08T05:00:00.000Z",
        late: "2026-03-08T04:59:00.000Z",
        lateDue: "2026-03-09T04:00:00.000Z",
      },
      {
        zone: "Atlantic/Azores",
        morning: "2026-03-28T10:00:00.000Z",
        morningDue: "2026-03-29T01:00:00.000Z",
        late: "2026-03-29T00:59:00.000Z",
        lateDue: "2026-03-30T00:00:00.000Z",
      },
    ];
    for (const row of zones) {
      expect(addReviewDays(new Date(row.morning), 1, row.zone).toISOString()).toBe(row.morningDue);
      expect(addReviewDays(new Date(row.late), 1, row.zone).toISOString()).toBe(row.lateDue);
      expect(addReviewDays(new Date(row.morning), 3, row.zone).getTime()).toBeGreaterThan(
        new Date(row.morningDue).getTime()
      );
    }
  });

  it("uses the saved zone, then a valid browser zone, then Chicago", () => {
    const at = new Date("2026-12-17T06:30:00.000Z");
    expect(MISSED_REVIEW_FALLBACK_TIME_ZONE).toBe("America/Chicago");
    expect(
      resolveMissedReviewTimeZone({ stored: "America/Denver", requested: "America/New_York" })
    ).toBe("America/Denver");
    expect(resolveMissedReviewTimeZone({ stored: "America/Denver", requested: "Not/AZone" })).toBe(
      "America/Denver"
    );
    expect(resolveMissedReviewTimeZone({ stored: null, requested: "America/Denver" })).toBe(
      "America/Denver"
    );
    expect(resolveMissedReviewTimeZone({ stored: "Not/AZone", requested: "" })).toBe(
      "America/Chicago"
    );
    expect(resolveMissedReviewTimeZone({ stored: null, requested: null })).toBe("America/Chicago");
    expect(addReviewDays(at, 1, "America/Denver").toISOString()).toBe("2026-12-18T07:00:00.000Z");
    expect(addReviewDays(at, 1).toISOString()).toBe("2026-12-18T06:00:00.000Z");
    expect(addReviewDays(at, 1, "Not/AZone").toISOString()).toBe(addReviewDays(at, 1, null).toISOString());
  });
});

describe("sibling pools", () => {
  it("keeps bank and clinical cursors apart on the same topic", () => {
    const dueAt = new Date(T0.getTime() + DAY);
    const picks = chooseDueReviewSet({
      due: [
        {
          itemId: "ngn:old:v1",
          topicKey: "sepsis",
          nextDue: dueAt,
          servable: false,
          clinical: true,
        },
        {
          itemId: "bank-old",
          topicKey: "sepsis",
          nextDue: dueAt,
          servable: false,
        },
      ],
      siblingsByTopic: new Map([["sepsis", ["bank-new"]]]),
      clinicalSiblingsByTopic: new Map([["sepsis", ["ngn:new:v1"]]]),
      now: dueAt,
    });
    expect(picks.map((pick) => pick.serveId).sort()).toEqual(["bank-new", "ngn:new:v1"]);
  });

  it("links only the swaps that were delivered, and only inside that sitting for a day", () => {
    const picks = [
      { serveId: "sibling", scheduleItemId: "retired", topicKey: "sepsis" },
      { serveId: "trimmed", scheduleItemId: "other", topicKey: "fluids" },
      { serveId: "kept", scheduleItemId: "kept", topicKey: "airway" },
    ];
    expect(deliveredSwapPicks(picks, ["sibling", "kept"])).toEqual([picks[0]]);
    expect(deliveredSwapPicks(picks, [])).toEqual([]);

    const launched = new Date("2026-12-16T15:00:00.000Z");
    const link = { servedItemId: "sibling", servedSessionId: "review-1", servedAt: launched };
    expect(servedLinkMatches(link, "review-1", new Date(launched.getTime() + 60_000))).toBe(true);
    expect(servedLinkMatches(link, "practice-2", new Date(launched.getTime() + 60_000))).toBe(false);
    expect(servedLinkMatches(link, "review-1", new Date(launched.getTime() + 25 * 60 * 60 * 1000))).toBe(
      false
    );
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

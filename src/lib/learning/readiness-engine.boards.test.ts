import { describe, expect, it } from "vitest";
import { getExamBlueprint } from "@/lib/engine/blueprints";
import { buildExamDayPlan } from "@/lib/learning/exam-day-plan";
import { readinessMeasureLine } from "@/lib/learning/nclex-readiness-line";
import {
  AREA_MIN_ANSWERS,
  BUILDING_ESTIMATE_LABEL,
  PRACTICE_MEASURE_DISCLAIMER,
  PRACTICE_MIN_ANSWERS,
  buildPracticeMeasure,
  type PracticeAnswer,
} from "@/lib/learning/practice-measure";
import type { ExamSlug } from "@/types/edtech";

const NOW = "2026-11-07T12:00:00.000Z";

const BOARDS: Array<{ examSlug: ExamSlug; fieldId: string; line: string }> = [
  {
    examSlug: "nclex",
    fieldId: "nursing",
    line: "Based on your answers so far, by client-need area.",
  },
  {
    examSlug: "usmle",
    fieldId: "usmle-step-1",
    line: "Based on your answers so far, by Step 1 content area.",
  },
  {
    examSlug: "usmle",
    fieldId: "usmle-step-2",
    line: "Based on your answers so far, by Step 2 CK content area.",
  },
  {
    examSlug: "usmle",
    fieldId: "usmle-step-3",
    line: "Based on your answers so far, by Step 3 content area.",
  },
  {
    examSlug: "naplex",
    fieldId: "pharmacy",
    line: "Based on your answers so far, by NAPLEX content domain.",
  },
  {
    examSlug: "pance",
    fieldId: "pance",
    line: "Based on your answers so far, by PANCE content category.",
  },
  {
    examSlug: "aanp-fnp",
    fieldId: "aanp-fnp",
    line: "Based on your answers so far, by AANP FNP domain.",
  },
  {
    examSlug: "npte-pt",
    fieldId: "npte-pt",
    line: "Based on your answers so far, by NPTE-PT content area.",
  },
];

function answersFor(
  fieldId: string,
  domains: Array<{ id: string }>,
  perArea: number,
  correct: boolean
): PracticeAnswer[] {
  const rows: PracticeAnswer[] = [];
  for (const domain of domains) {
    for (let index = 0; index < perArea; index += 1) {
      rows.push({
        questionId: `${fieldId}-${domain.id}-${index}`,
        boardId: fieldId,
        domainId: domain.id,
        correct,
        createdAt: NOW,
        difficulty: index % 3 === 0 ? 2.4 : 1,
      });
    }
  }
  return rows;
}

describe("readiness engine by board", () => {
  it.each(BOARDS)("$fieldId uses the official outline and the same release rules", (board) => {
    const blueprint = getExamBlueprint(board.fieldId);
    expect(blueprint?.categories.length).toBeGreaterThan(0);
    const weight = blueprint!.categories.reduce((sum, category) => sum + category.weight, 0);
    expect(weight).toBeGreaterThan(0.98);
    expect(weight).toBeLessThanOrEqual(1.001);
    expect(readinessMeasureLine(board.examSlug, board.fieldId)).toBe(board.line);

    const domains = blueprint!.categories.map((category) => ({
      id: category.id,
      label: category.label,
      blueprintWeightPct: Math.round(category.weight * 1000) / 10,
    }));

    const empty = buildPracticeMeasure({
      boardId: board.fieldId,
      now: NOW,
      domains,
      answers: [],
      openIncorrect: 0,
    });
    expect(empty.score).toBe(0);
    expect(empty.scoreReleased).toBe(false);
    expect(empty.estimateLabel).toBe(BUILDING_ESTIMATE_LABEL);
    expect(empty.confidenceLow).toBeNull();
    expect(empty.sampleNote).toBe(`Need ${PRACTICE_MIN_ANSWERS} more answers.`);
    expect(empty.nextAreas.length).toBeGreaterThan(0);
    expect(empty.nextLine).toMatch(/^Practice .+ next\.$/);

    const oneArea = domains[0]!;
    const onlyOne = buildPracticeMeasure({
      boardId: board.fieldId,
      now: NOW,
      domains,
      answers: answersFor(board.fieldId, [oneArea], PRACTICE_MIN_ANSWERS, true),
      openIncorrect: 0,
    });
    expect(onlyOne.sampleCount).toBe(PRACTICE_MIN_ANSWERS);
    expect(onlyOne.scoreReleased).toBe(false);
    expect(onlyOne.estimateLabel).toBe(BUILDING_ESTIMATE_LABEL);
    expect(onlyOne.sampleNote).toMatch(/Need more answers in |Need \d+ more answers? in /);
    expect(onlyOne.confidenceLow).toBeNull();

    const perArea = Math.max(AREA_MIN_ANSWERS, Math.ceil(PRACTICE_MIN_ANSWERS / domains.length));
    const covered = buildPracticeMeasure({
      boardId: board.fieldId,
      now: NOW,
      domains,
      answers: answersFor(board.fieldId, domains, perArea, true),
      openIncorrect: 1,
    });
    expect(covered.scoreReleased).toBe(true);
    expect(covered.estimateLabel).toBeNull();
    expect(covered.confidenceLow).not.toBeNull();
    expect(covered.confidenceHigh).not.toBeNull();
    expect(covered.confidenceLow!).toBeLessThanOrEqual(covered.score);
    expect(covered.confidenceHigh!).toBeGreaterThanOrEqual(covered.score);
    expect(covered.confidenceHigh).toBeLessThanOrEqual(100);
    expect(covered.disclaimer).toBe(PRACTICE_MEASURE_DISCLAIMER);
    expect(`${covered.headline} ${covered.nextLine ?? ""} ${covered.disclaimer}`).not.toMatch(
      /you will pass|guaranteed|pass rate/i
    );

    const heavy = [...domains].sort((a, b) => b.blueprintWeightPct - a.blueprintWeightPct)[0]!;
    const light = [...domains].sort((a, b) => a.blueprintWeightPct - b.blueprintWeightPct)[0]!;
    if (heavy.id !== light.id) {
      const weakHeavy = buildPracticeMeasure({
        boardId: board.fieldId,
        now: NOW,
        domains,
        answers: [
          ...answersFor(board.fieldId, domains.filter((domain) => domain.id !== heavy.id), perArea, true),
          ...answersFor(board.fieldId, [heavy], perArea, false),
        ],
        openIncorrect: 2,
      });
      const weakLight = buildPracticeMeasure({
        boardId: board.fieldId,
        now: NOW,
        domains,
        answers: [
          ...answersFor(board.fieldId, domains.filter((domain) => domain.id !== light.id), perArea, true),
          ...answersFor(board.fieldId, [light], perArea, false),
        ],
        openIncorrect: 2,
      });
      expect(weakHeavy.score).toBeLessThanOrEqual(weakLight.score);
      expect(weakHeavy.nextLine ?? "").toContain(heavy.label);
    }

    const plan = buildExamDayPlan({
      examSlug: board.examSlug,
      examName: blueprint!.examName,
      fieldId: board.fieldId,
      now: new Date(NOW),
      totalAttempts: covered.sampleCount,
      recentAccuracyPct: covered.accuracyPct,
      recentWindowAttempts: covered.sampleCount,
      openIncorrect: 1,
      topics: domains.map((domain) => ({
        id: domain.id,
        label: domain.label,
        blueprintWeightPct: domain.blueprintWeightPct,
        attempts: perArea,
        accuracyPct: 100,
        coveragePct: 40,
        practiceHref: `/question-bank?subjectId=${domain.id}`,
      })),
      answers: answersFor(board.fieldId, domains, perArea, true),
    });
    expect(plan.readiness.measureLine).toBe(board.line);
    expect(plan.readiness.scoreReleased).toBe(true);
    expect(plan.readiness.score).toBe(covered.score);
    expect(plan.readiness.confidenceLow).toBe(covered.confidenceLow);
    expect(plan.readiness.nextLine).toBe(covered.nextLine);
  });

  it("keeps MPJE on the same engine without inventing a percent outline", () => {
    expect(getExamBlueprint("mpje")).toBeUndefined();
    const plan = buildExamDayPlan({
      examSlug: "mpje",
      examName: "MPJE",
      fieldId: "mpje",
      now: new Date(NOW),
      totalAttempts: 80,
      recentAccuracyPct: 90,
      recentWindowAttempts: 80,
      openIncorrect: 0,
      topics: [],
    });
    expect(plan.readiness.measureLine).toBe(
      "Based on your answers so far, by MPJE competency area."
    );
    expect(plan.readiness.scoreReleased).toBe(false);
    expect(plan.readiness.estimateLabel).toBe(BUILDING_ESTIMATE_LABEL);
    expect(plan.readiness.confidenceLow).toBeNull();
    expect(plan.readiness.sampleDetail).toMatch(/Answer questions across the outline|Need /);
    expect(JSON.stringify(plan.readiness)).not.toMatch(/you will pass|pass rate/i);
  });

  it("drops flagged items and keeps an all-correct set inside a range", () => {
    const domains = [
      { id: "a", label: "Alpha", blueprintWeightPct: 60 },
      { id: "b", label: "Beta", blueprintWeightPct: 40 },
    ];
    const clean = answersFor("nursing", domains, 20, true);
    const withFlagged = [
      ...clean,
      {
        questionId: "bad",
        boardId: "nursing",
        domainId: "a",
        correct: false,
        createdAt: NOW,
        flagged: true,
      },
    ];
    const plain = buildPracticeMeasure({
      boardId: "nursing",
      now: NOW,
      domains,
      answers: clean,
      openIncorrect: 0,
    });
    const flagged = buildPracticeMeasure({
      boardId: "nursing",
      now: NOW,
      domains,
      answers: withFlagged,
      openIncorrect: 0,
    });
    expect(flagged.score).toBe(plain.score);
    expect(flagged.accuracyPct).toBe(100);
    expect(flagged.scoreReleased).toBe(true);
    expect(flagged.confidenceLow).toBeLessThan(flagged.score);
    expect(flagged.confidenceHigh).toBeGreaterThanOrEqual(flagged.score);
  });
});

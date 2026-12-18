import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  analysisIsNclexCat,
  buildSessionConfig,
  fullExamUsageCharge,
  parseFullExamLengthPreset,
  resolveChosenLengthPreset,
  resolveExamServeCount,
  resolveLengthPresetFromQuestionCount,
  resolveNclexCatEnabled,
  resolveStartLengthPreset,
  trialCatAnswerCharge,
  trialNclexCatPool,
} from "./config";
import { EXAM_CATALOG, EXAM_SLUGS } from "@/lib/edtech/exams";
import { CAT_MAX_QUESTIONS, NCLEX_CAT_TIME_LIMIT_SEC } from "@/lib/questions/cat-engine";

describe("buildSessionConfig", () => {
  it("uses length wheel counts for 50/100 sprints on every board", () => {
    for (const slug of EXAM_SLUGS) {
      expect(buildSessionConfig(slug, "100", false).questionCount).toBe(100);
      expect(buildSessionConfig(slug, "100", true).adaptive).toBe(false);
      expect(buildSessionConfig(slug, "50", true).questionCount).toBe(50);
      expect(buildSessionConfig(slug, "50", true).adaptive).toBe(false);
    }
  });

  it("keeps a chosen sprint shorter than that board's full-length clock", () => {
    const cases = [
      { slug: "naplex" as const, full: 225 },
      { slug: "pance" as const, full: 300 },
      { slug: "aanp-fnp" as const, full: 150 },
      { slug: "npte-pt" as const, full: 225 },
    ];
    for (const exam of cases) {
      const sprint = buildSessionConfig(exam.slug, "50", true);
      const full = buildSessionConfig(exam.slug, "full", true);
      expect(sprint.questionCount).toBe(50);
      expect(sprint.timeLimitSec).toBeGreaterThan(0);
      expect(sprint.timeLimitSec).toBeLessThan(full.timeLimitSec);
      expect(full.questionCount).toBe(exam.full);
    }

    const step1Sprint = buildSessionConfig("usmle", "50", true, { fieldId: "usmle-step-1" });
    const step1Full = buildSessionConfig("usmle", "full", true, { fieldId: "usmle-step-1" });
    expect(step1Sprint.questionCount).toBe(50);
    expect(step1Sprint.lengthPreset).toBe("50");
    expect(step1Sprint.timeLimitSec).toBe(Math.round((8 * 60 * 60 * 50) / 280));
    expect(step1Full.questionCount).toBe(280);
    expect(step1Full.timeLimitSec).toBe(8 * 60 * 60);
    expect(step1Sprint.timeLimitSec).toBeLessThan(step1Full.timeLimitSec);

    const step3Sprint = buildSessionConfig("usmle", "50", true, { fieldId: "usmle-step-3" });
    const step3Full = buildSessionConfig("usmle", "full", true, { fieldId: "usmle-step-3" });
    expect(step3Full.questionCount).toBe(200);
    expect(step3Sprint.questionCount).toBe(50);
    expect(step3Sprint.timeLimitSec).toBeLessThan(step3Full.timeLimitSec);
  });

  it("uses catalog full-length counts for full mocks", () => {
    expect(buildSessionConfig("naplex", "full", true).questionCount).toBe(225);
    expect(buildSessionConfig("pance", "full", true).questionCount).toBe(300);
    expect(buildSessionConfig("aanp-fnp", "full", true).questionCount).toBe(150);
    expect(buildSessionConfig("aanp-fnp", "full", true).timeLimitSec).toBe(180 * 60);
    expect(buildSessionConfig("npte-pt", "full", true).questionCount).toBe(225);
    expect(buildSessionConfig("npte-pt", "full", true).timeLimitSec).toBe(300 * 60);
    expect(buildSessionConfig("usmle", "full", true).questionCount).toBe(280);
    expect(
      buildSessionConfig("usmle", "full", true, { fieldId: "usmle-step-3" }).questionCount
    ).toBe(200);
  });

  it("enables the live picker on every full exam", () => {
    for (const slug of ["naplex", "pance", "aanp-fnp", "npte-pt", "usmle"] as const) {
      const full = buildSessionConfig(slug, "full", true, {
        fieldId: slug === "usmle" ? "usmle-step-1" : undefined,
      });
      expect(full.liveAdaptive).toBe(true);
      expect(full.adaptive).toBe(true);
    }
    expect(buildSessionConfig("nclex", "50", true).liveAdaptive).toBeFalsy();
    expect(buildSessionConfig("pance", "100", true).liveAdaptive).toBeFalsy();
  });

  it("defaults NCLEX full-length to practice CAT (85–150, 5h)", () => {
    const cfg = buildSessionConfig("nclex", "full", true);
    expect(cfg.adaptive).toBe(true);
    expect(cfg.liveAdaptive).toBe(true);
    expect(cfg.nclexCat).toBe(true);
    expect(cfg.nclexExamMode).toBe(true);
    expect(cfg.nclexCaseShape).toBe(true);
    expect(cfg.questionCount).toBe(CAT_MAX_QUESTIONS);
    expect(cfg.timeLimitSec).toBe(NCLEX_CAT_TIME_LIMIT_SEC);
  });

  it("shapes every NCLEX sitting without turning a sprint into exam mode", () => {
    const sprint = buildSessionConfig("nclex", "50", true);
    const extended = buildSessionConfig("nclex", "100", true);
    expect(sprint.nclexCaseShape).toBe(true);
    expect(sprint.nclexExamMode).toBe(false);
    expect(sprint.nclexCat).toBe(false);
    expect(sprint.adaptive).toBe(false);
    const nclex = EXAM_CATALOG.nclex;
    const scaled = (count: number) =>
      Math.round(((nclex.simulatedDurationMin * 60) / nclex.simulatedQuestionCount) * count);
    expect(sprint.questionCount).toBe(50);
    expect(sprint.timeLimitSec).toBe(scaled(50));

    expect(extended.nclexCaseShape).toBe(true);
    expect(extended.nclexExamMode).toBe(false);
    expect(extended.nclexCat).toBe(false);
    expect(extended.questionCount).toBe(100);
    expect(extended.timeLimitSec).toBe(scaled(100));

    const fixed = buildSessionConfig("nclex", "full", true, { nclexCat: false });
    expect(fixed.nclexCaseShape).toBe(true);
    expect(fixed.nclexExamMode).toBe(true);
    expect(fixed.nclexCat).toBe(false);
    expect(fixed.questionCount).toBe(85);
    expect(fixed.timeLimitSec).toBe(5 * 60 * 60);

    const maximum = buildSessionConfig("nclex", "full", true, { nclexLength: "maximum" });
    expect(maximum.nclexCaseShape).toBe(true);
    expect(maximum.nclexExamMode).toBe(true);
    expect(maximum.questionCount).toBe(CAT_MAX_QUESTIONS);

    expect(buildSessionConfig("naplex", "50", true).nclexCaseShape).toBeUndefined();
    expect(buildSessionConfig("naplex", "full", true).nclexExamMode).toBeUndefined();
  });

  it("allows fixed 85 NCLEX when CAT is explicitly disabled", () => {
    const cfg = buildSessionConfig("nclex", "full", true, { nclexCat: false });
    expect(cfg.nclexCat).toBe(false);
    expect(cfg.adaptive).toBe(false);
    expect(cfg.questionCount).toBe(85);
    expect(cfg.timeLimitSec).toBe(5 * 60 * 60); // 300 min catalog base for 85Q
  });

  it("prefeches CAT_MAX pool when nclexCat is set (supports early stop)", () => {
    expect(buildSessionConfig("nclex", "full", true, { nclexCat: true }).questionCount).toBe(
      CAT_MAX_QUESTIONS
    );
    expect(
      buildSessionConfig("nclex", "full", true, { nclexCat: true, nclexLength: "maximum" })
        .questionCount
    ).toBe(CAT_MAX_QUESTIONS);
  });
});

describe("resolveNclexCatEnabled", () => {
  it("defaults full to CAT and keeps sprints fixed unless opted in", () => {
    expect(resolveNclexCatEnabled("full")).toBe(true);
    expect(resolveNclexCatEnabled("full", false)).toBe(false);
    expect(resolveNclexCatEnabled("50")).toBe(false);
    expect(resolveNclexCatEnabled("50", true)).toBe(true);
  });
});

describe("resolveChosenLengthPreset", () => {
  const options = [{ preset: "50" as const }, { preset: "100" as const }, { preset: "full" as const }];

  it("keeps a chosen 50 when the deep link still says full", () => {
    expect(
      resolveChosenLengthPreset({
        options,
        chosen: "50",
        initialMode: "full",
        fallback: "full",
      })
    ).toBe("50");
  });

  it("uses the deep link only before the student chooses", () => {
    expect(
      resolveChosenLengthPreset({
        options,
        chosen: null,
        initialMode: "full",
        fallback: "50",
      })
    ).toBe("full");
  });
});

describe("resolveStartLengthPreset", () => {
  it("uses the sent question count when lengthPreset is a stale full", () => {
    expect(
      resolveStartLengthPreset({
        examSlug: "usmle",
        fieldId: "usmle-step-1",
        lengthPreset: "full",
        questionCount: 50,
      })
    ).toBe("50");
    expect(
      resolveStartLengthPreset({
        examSlug: "naplex",
        lengthPreset: "full",
        questionCount: 50,
      })
    ).toBe("50");
    expect(
      resolveStartLengthPreset({
        examSlug: "nclex",
        lengthPreset: "full",
        questionCount: 100,
      })
    ).toBe("100");
  });

  it("maps a Step 3 full count back to full", () => {
    expect(
      resolveStartLengthPreset({
        examSlug: "usmle",
        fieldId: "usmle-step-3",
        lengthPreset: "50",
        questionCount: 200,
      })
    ).toBe("full");
  });
});

describe("full exam index does not force full length", () => {
  it("forwards an explicit mode and does not invent mode=full", () => {
    const page = readFileSync(
      new URL("../../app/(app)/full-exam/page.tsx", import.meta.url),
      "utf8"
    );
    expect(page).not.toContain('sp.mode ?? "full"');
    expect(page).toContain("if (sp.mode) qs.set(\"mode\", sp.mode)");
  });
});

describe("parseFullExamLengthPreset", () => {
  it("parses sprint and full presets", () => {
    expect(parseFullExamLengthPreset("50")).toBe("50");
    expect(parseFullExamLengthPreset("100q")).toBe("100");
    expect(parseFullExamLengthPreset("full-length")).toBe("full");
    expect(parseFullExamLengthPreset("")).toBe("50");
  });
});

describe("resolveLengthPresetFromQuestionCount", () => {
  it("maps sprint counts for every board", () => {
    for (const slug of EXAM_SLUGS) {
      expect(resolveLengthPresetFromQuestionCount(slug, 50)).toBe("50");
      expect(resolveLengthPresetFromQuestionCount(slug, 100)).toBe("100");
    }
  });

  it("maps full-length counts per catalog", () => {
    expect(resolveLengthPresetFromQuestionCount("naplex", 225)).toBe("full");
    expect(resolveLengthPresetFromQuestionCount("pance", 300)).toBe("full");
    expect(resolveLengthPresetFromQuestionCount("aanp-fnp", 150)).toBe("full");
    expect(resolveLengthPresetFromQuestionCount("aanp-fnp", 135)).toBe("full");
    expect(resolveLengthPresetFromQuestionCount("npte-pt", 225)).toBe("full");
    expect(resolveLengthPresetFromQuestionCount("npte-pt", 250)).toBe("full");
    expect(resolveLengthPresetFromQuestionCount("nclex", 85)).toBe("full");
    expect(resolveLengthPresetFromQuestionCount("nclex", 150, { nclexLength: "maximum" })).toBe(
      "full"
    );
  });
});

describe("trial NCLEX CAT pool", () => {
  it("caps the pool at the remaining balance when at least 85 are left", () => {
    expect(trialNclexCatPool(100)).toEqual({ ok: true, questionCount: 100 });
    expect(trialNclexCatPool(85)).toEqual({ ok: true, questionCount: 85 });
    expect(trialNclexCatPool(150)).toEqual({ ok: true, questionCount: 150 });
    expect(trialNclexCatPool(200)).toEqual({ ok: true, questionCount: CAT_MAX_QUESTIONS });
  });

  it("refuses a full simulation below 85 with the remaining count", () => {
    expect(trialNclexCatPool(84)).toEqual({
      ok: false,
      message: "A full simulation needs at least 85 questions. You have 84 left.",
    });
    expect(trialNclexCatPool(1)).toEqual({
      ok: false,
      message: "A full simulation needs at least 85 questions. You have 1 left.",
    });
    expect(trialNclexCatPool(0)).toEqual({
      ok: false,
      message: "A full simulation needs at least 85 questions. You have 0 left.",
    });
  });
});

describe("resolveExamServeCount", () => {
  it("accepts a trimmed trial count and keeps paid mismatches capped", () => {
    expect(
      resolveExamServeCount({
        plan: "trial",
        nclexCat: false,
        requestedCount: 50,
        allowedCount: 30,
        remaining: 30,
      })
    ).toEqual({ ok: true, questionCount: 30, billAnswered: false });
    expect(
      resolveExamServeCount({
        plan: "pro",
        nclexCat: false,
        requestedCount: 50,
        allowedCount: 30,
        remaining: null,
      })
    ).toMatchObject({ ok: false, status: 403, code: "SESSION_SIZE_CAPPED" });
  });

  it("caps a trial CAT at the remaining balance and bills answers", () => {
    expect(
      resolveExamServeCount({
        plan: "trial",
        nclexCat: true,
        requestedCount: 150,
        allowedCount: 100,
        remaining: 100,
      })
    ).toEqual({ ok: true, questionCount: 100, billAnswered: true });
    expect(
      resolveExamServeCount({
        plan: "trial",
        nclexCat: true,
        requestedCount: 150,
        allowedCount: 84,
        remaining: 84,
      })
    ).toEqual({
      ok: false,
      status: 403,
      code: "TRIAL_CAT_MINIMUM",
      error: "A full simulation needs at least 85 questions. You have 84 left.",
      remainingTrialTotal: 84,
    });
  });
});

describe("full exam usage charge", () => {
  it("counts trial CAT answers instead of the prefetched pool", () => {
    expect(
      fullExamUsageCharge({
        plan: "trial",
        nclexCat: true,
        prefetchedCount: 100,
        answeredCount: 0,
      })
    ).toBe(0);
    expect(
      fullExamUsageCharge({
        plan: "trial",
        nclexCat: true,
        prefetchedCount: 100,
        answeredCount: 87,
      })
    ).toBe(87);
    expect(
      fullExamUsageCharge({
        plan: "trial",
        nclexCat: false,
        prefetchedCount: 40,
        answeredCount: 10,
      })
    ).toBe(40);
    expect(
      fullExamUsageCharge({
        plan: "pro",
        nclexCat: true,
        prefetchedCount: 150,
        answeredCount: 85,
      })
    ).toBe(150);
  });

  it("charges only newly scored trial CAT answers", () => {
    expect(
      trialCatAnswerCharge({
        plan: "trial",
        nclexCat: true,
        previouslyAnswered: 10,
        answeredNow: 11,
      })
    ).toBe(1);
    expect(
      trialCatAnswerCharge({
        plan: "trial",
        nclexCat: true,
        previouslyAnswered: 10,
        answeredNow: 10,
      })
    ).toBe(0);
    expect(
      trialCatAnswerCharge({
        plan: "pro",
        nclexCat: true,
        previouslyAnswered: 0,
        answeredNow: 85,
      })
    ).toBe(0);
    expect(
      trialCatAnswerCharge({
        plan: "trial",
        nclexCat: false,
        previouslyAnswered: 0,
        answeredNow: 40,
      })
    ).toBe(0);
    expect(analysisIsNclexCat({ sessionConfig: { nclexCat: true } })).toBe(true);
    expect(analysisIsNclexCat({ sessionConfig: { nclexCat: false } })).toBe(false);
    expect(analysisIsNclexCat(null)).toBe(false);
  });
});

import { EXAM_CATALOG } from "@/lib/edtech/exams";
import { resolveBoardFullQuestionCount } from "@/lib/exam/exam-lengths";
import { isUsmleFieldId, usmleStepDefinition } from "@/lib/exam-prep/usmle/steps";
import {
  fullExamLaunchHref,
  fullExamHref,
  fullExamResultsHref,
  fullExamSessionHref,
  parseFullExamLengthPreset,
} from "@/lib/full-exam/hrefs";
import { isBoardFullQuestionCount } from "@/lib/exam/board-simulator-specs";
import {
  CAT_MAX_QUESTIONS,
  CAT_MIN_QUESTIONS,
  NCLEX_CAT_TIME_LIMIT_SEC,
} from "@/lib/questions/cat-engine";
import type { ExamSlug } from "@/types/edtech";
import type { FullExamLengthPreset, FullExamSessionConfig } from "@/types/full-exam";

export {
  fullExamHref,
  fullExamLaunchHref,
  fullExamResultsHref,
  fullExamSessionHref,
  parseFullExamLengthPreset,
};

export type LengthOption = {
  preset: FullExamLengthPreset;
  label: string;
  description: string;
  questionCount: number;
};

/** Exam-specific length choices shown on the launcher. */
export function getLengthOptions(examSlug: ExamSlug, fieldId?: string): LengthOption[] {
  const exam = EXAM_CATALOG[examSlug];
  let full = exam.simulatedQuestionCount;
  if (examSlug === "usmle" && fieldId) {
    full = resolveBoardFullQuestionCount(fieldId);
  }

  if (examSlug === "nclex") {
    return [
      {
        preset: "50",
        label: "50 Questions",
        description: "Focused sprint — great for a daily simulation.",
        questionCount: 50,
      },
      {
        preset: "100",
        label: "100 Questions",
        description: "Extended run — builds stamina and pacing.",
        questionCount: 100,
      },
      {
        preset: "full",
        label: "Full NCLEX (CAT)",
        description:
          "Exam mode · 85–150 questions · 3 cases before item 86 · 5 hours.",
        questionCount: full,
      },
    ];
  }

  // USMLE: 100-Q form is the lightweight self-assessment analogue (blueprint-balanced).
  if (examSlug === "usmle") {
    const stepName =
      fieldId && isUsmleFieldId(fieldId)
        ? usmleStepDefinition(fieldId)?.shortName ?? "Selected step"
        : "Selected step";
    return [
      {
        preset: "50",
        label: `${stepName} · 50 questions`,
        description: `Timed sprint of ${stepName} items only. It does not include the other USMLE steps.`,
        questionCount: 50,
      },
      {
        preset: "100",
        label: `${stepName} self-assessment`,
        description: `100 blueprint-balanced ${stepName} items. Practice coverage for this step only — not a pass prediction.`,
        questionCount: 100,
      },
      {
        preset: "full",
        label: `${stepName} full-length simulation`,
        description: `${full} ${stepName} questions. Mimics that step's length. It does not cover the other steps.`,
        questionCount: full,
      },
    ];
  }

  if (examSlug === "pance") {
    return [
      {
        preset: "50",
        label: "50 Questions",
        description: "One short timed block.",
        questionCount: 50,
      },
      {
        preset: "100",
        label: "100 Questions",
        description: "Extended timed set.",
        questionCount: 100,
      },
      {
        preset: "full",
        label: "Full-length PANCE",
        description: `${full} questions in 5 blocks of 60, with a break between blocks.`,
        questionCount: full,
      },
    ];
  }

  return [
    {
      preset: "50",
      label: "50 Questions",
      description: "Focused sprint — great for a daily simulation.",
      questionCount: 50,
    },
    {
      preset: "100",
      label: "100 Questions",
      description: "Extended run — builds stamina and pacing.",
      questionCount: 100,
    },
    {
      preset: "full",
      label: "Full-Length Adaptive",
      description: `${full} questions · mimics real ${exam.shortName} length with mixed topics.`,
      questionCount: full,
    },
  ];
}

/** Scale official exam duration to the selected question count. */
export function computeTimeLimitSec(
  examSlug: ExamSlug,
  questionCount: number,
  timed: boolean,
  fieldId?: string
): number {
  if (!timed) return 0;
  if (examSlug === "usmle" && fieldId && isUsmleFieldId(fieldId)) {
    const step = usmleStepDefinition(fieldId);
    if (step) {
      const secPerQuestion = (step.simulatedDurationMin * 60) / step.simulatedQuestionCount;
      return Math.round(secPerQuestion * questionCount);
    }
  }
  const exam = EXAM_CATALOG[examSlug];
  const secPerQuestion = (exam.simulatedDurationMin * 60) / exam.simulatedQuestionCount;
  return Math.round(secPerQuestion * questionCount);
}

/**
 * Whether NCLEX full-length should run practice CAT.
 * Full preset defaults ON (real NCLEX is always CAT); pass `nclexCat: false` for fixed 85.
 */
export function resolveNclexCatEnabled(
  preset: FullExamLengthPreset,
  nclexCat?: boolean
): boolean {
  if (preset !== "full") return nclexCat === true;
  return nclexCat !== false;
}

export function buildSessionConfig(
  examSlug: ExamSlug,
  preset: FullExamLengthPreset,
  timed: boolean,
  opts?: {
    nclexLength?: "minimum" | "maximum";
    focusAreas?: string[];
    nclexCat?: boolean;
    /** USMLE step field — overrides full-length count (e.g. Step 3 = 200). */
    fieldId?: string;
  }
): FullExamSessionConfig {
  const option = getLengthOptions(examSlug, opts?.fieldId).find((o) => o.preset === preset)!;
  let questionCount = option.questionCount;
  if (examSlug === "nclex" && opts?.nclexLength === "maximum") {
    questionCount = 150;
  }
  const nclexCat =
    examSlug === "nclex" && resolveNclexCatEnabled(preset, opts?.nclexCat);
  const nclexExamMode = examSlug === "nclex" && (preset === "full" || nclexCat);
  // Case layout is independent of answer lock, the clock, and exam-mode labels.
  const nclexCaseShape = examSlug === "nclex";
  // Prefetch the full CAT pool so live stop rules (85–150) can fire early.
  // Trial sittings cap this pool at the remaining balance in the start route.
  if (nclexCat) {
    questionCount = CAT_MAX_QUESTIONS;
  }
  const timeLimitSec = nclexCat
    ? timed
      ? NCLEX_CAT_TIME_LIMIT_SEC
      : 0
    : computeTimeLimitSec(examSlug, questionCount, timed, opts?.fieldId);
  const liveAdaptive =
    preset === "full" &&
    (examSlug === "usmle" ||
      examSlug === "naplex" ||
      examSlug === "pance" ||
      examSlug === "aanp-fnp" ||
      examSlug === "npte-pt" ||
      nclexCat);
  return {
    lengthPreset: preset,
    questionCount,
    timed,
    timeLimitSec,
    adaptive: liveAdaptive,
    liveAdaptive,
    ...(examSlug === "nclex"
      ? { nclexLength: opts?.nclexLength ?? "minimum", nclexCat, nclexExamMode, nclexCaseShape }
      : {}),
    ...(opts?.focusAreas?.length ? { focusAreas: opts.focusAreas } : {}),
  };
}

export type ExamServeCount =
  | { ok: true; questionCount: number; billAnswered: boolean }
  | {
      ok: false;
      status: 403;
      code: "SESSION_SIZE_CAPPED" | "TRIAL_CAT_MINIMUM";
      error: string;
      remainingTrialTotal?: number;
    };

/**
 * Trial NCLEX CAT pool. At least 85 questions are required. A larger remaining
 * balance caps the prefetched pool (never above the 150-question maximum).
 */
export function trialNclexCatPool(remaining: number):
  | { ok: true; questionCount: number }
  | { ok: false; message: string } {
  const left = Number.isFinite(remaining) ? Math.max(0, Math.floor(remaining)) : 0;
  if (left < CAT_MIN_QUESTIONS) {
    return {
      ok: false,
      message: `A full simulation needs at least ${CAT_MIN_QUESTIONS} questions. You have ${left} left.`,
    };
  }
  return { ok: true, questionCount: Math.min(CAT_MAX_QUESTIONS, left) };
}

/**
 * How many questions to assemble, and whether to bill the prefetch.
 * Trial users may sit a shorter exam than they asked for. Trial CAT bills
 * answers later, not the prefetched pool.
 */
export function resolveExamServeCount(input: {
  plan: string;
  nclexCat: boolean;
  requestedCount: number;
  allowedCount: number;
  remaining: number | null;
}): ExamServeCount {
  if (input.plan === "trial" && input.nclexCat) {
    const remaining = input.remaining ?? input.allowedCount;
    const cat = trialNclexCatPool(remaining);
    if (!cat.ok) {
      const left = Number.isFinite(remaining) ? Math.max(0, Math.floor(remaining)) : 0;
      return {
        ok: false,
        status: 403,
        code: "TRIAL_CAT_MINIMUM",
        error: cat.message,
        remainingTrialTotal: left,
      };
    }
    return { ok: true, questionCount: cat.questionCount, billAnswered: true };
  }
  if (input.allowedCount !== input.requestedCount) {
    if (input.plan === "trial" && input.allowedCount > 0) {
      return { ok: true, questionCount: input.allowedCount, billAnswered: false };
    }
    return {
      ok: false,
      status: 403,
      code: "SESSION_SIZE_CAPPED",
      error: `Your plan allows ${input.allowedCount} questions per session. Choose ${input.allowedCount} or fewer, or upgrade for larger sessions.`,
    };
  }
  return { ok: true, questionCount: input.requestedCount, billAnswered: false };
}

/** Trial CAT charges answers. Every other sitting charges the prefetched pool. */
export function fullExamUsageCharge(input: {
  plan: string;
  nclexCat: boolean;
  prefetchedCount: number;
  answeredCount: number;
}): number {
  const answered = Number.isFinite(input.answeredCount)
    ? Math.max(0, Math.floor(input.answeredCount))
    : 0;
  const prefetched = Number.isFinite(input.prefetchedCount)
    ? Math.max(0, Math.floor(input.prefetchedCount))
    : 0;
  if (input.plan === "trial" && input.nclexCat) return answered;
  return prefetched;
}

/** Newly scored answers on a trial CAT sitting. Updates of the same item are free. */
export function trialCatAnswerCharge(input: {
  plan: string;
  nclexCat: boolean;
  previouslyAnswered: number;
  answeredNow: number;
}): number {
  if (input.plan !== "trial" || !input.nclexCat) return 0;
  const before = Number.isFinite(input.previouslyAnswered)
    ? Math.max(0, Math.floor(input.previouslyAnswered))
    : 0;
  const after = Number.isFinite(input.answeredNow)
    ? Math.max(0, Math.floor(input.answeredNow))
    : 0;
  return Math.max(0, after - before);
}

export function analysisIsNclexCat(analysis: unknown): boolean {
  if (!analysis || typeof analysis !== "object") return false;
  const config = (analysis as { sessionConfig?: { nclexCat?: unknown } }).sessionConfig;
  return config?.nclexCat === true;
}

/**
 * Wheel selection wins over a deep-link mode. A later render must not put
 * Full back after the student already chose 50.
 */
export function resolveChosenLengthPreset(params: {
  options: readonly { preset: FullExamLengthPreset }[];
  chosen?: FullExamLengthPreset | null;
  initialMode?: string | null;
  fallback: FullExamLengthPreset;
}): FullExamLengthPreset {
  const allowed = new Set(params.options.map((option) => option.preset));
  if (params.chosen && allowed.has(params.chosen)) return params.chosen;
  if (params.initialMode) {
    const fromUrl = parseFullExamLengthPreset(params.initialMode);
    if (allowed.has(fromUrl)) return fromUrl;
  }
  if (allowed.has(params.fallback)) return params.fallback;
  return params.options[0]?.preset ?? params.fallback;
}

/**
 * The question count on the start request wins when it is one of this board's
 * presets. A stale lengthPreset of "full" cannot widen a 50-question sprint.
 */
export function resolveStartLengthPreset(params: {
  examSlug: ExamSlug;
  fieldId?: string;
  lengthPreset?: string | null;
  questionCount?: number | null;
}): FullExamLengthPreset {
  const options = getLengthOptions(params.examSlug, params.fieldId);
  const count = params.questionCount;
  if (typeof count === "number" && Number.isFinite(count) && count > 0) {
    const matched = options.find((option) => option.questionCount === count);
    if (matched) return matched.preset;
  }
  const parsed = parseFullExamLengthPreset(params.lengthPreset);
  if (options.some((option) => option.preset === parsed)) return parsed;
  return options[0]?.preset ?? "50";
}

export function formatMmSs(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** Results copy: "8 min 56 sec", never a glued "8min". */
export function formatExamDuration(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec) || 0);
  const hours = Math.floor(sec / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  const seconds = sec % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} hr`);
  if (minutes > 0 || hours > 0) parts.push(`${minutes} min`);
  parts.push(`${seconds} sec`);
  return parts.join(" ");
}

/** Live exam clock — always H:M:S (e.g. 0:45:30, 2:30:00). */
export function formatHms(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

/** Map a target question count back to a launcher length preset for any board. */
export function resolveLengthPresetFromQuestionCount(
  examSlug: ExamSlug,
  questionCount: number,
  opts?: { nclexLength?: "minimum" | "maximum" }
): FullExamLengthPreset {
  const options = getLengthOptions(examSlug);
  const sprint50 = options.find((o) => o.preset === "50");
  const sprint100 = options.find((o) => o.preset === "100");
  const full = options.find((o) => o.preset === "full");

  if (sprint50 && questionCount === sprint50.questionCount) return "50";
  if (sprint100 && questionCount === sprint100.questionCount) return "100";

  if (examSlug === "nclex") {
    // Fixed 85, CAT pool 150, or explicit maximum all map to the full preset.
    if (
      questionCount === EXAM_CATALOG.nclex.simulatedQuestionCount ||
      questionCount === CAT_MAX_QUESTIONS ||
      (opts?.nclexLength === "maximum" && questionCount === 150)
    ) {
      return "full";
    }
  } else if (full && (questionCount === full.questionCount || isBoardFullQuestionCount(examSlug, questionCount))) {
    return "full";
  }

  if (questionCount <= 50) return "50";
  if (questionCount <= 100) return "100";
  return "full";
}

export function fullExamModeTitle(
  examSlug: ExamSlug,
  preset: FullExamLengthPreset,
  fieldId?: string
): string {
  const option = getLengthOptions(examSlug, fieldId).find((o) => o.preset === preset);
  if (!option) return `${EXAM_CATALOG[examSlug].shortName} Practice Test`;
  if (examSlug === "usmle" && preset === "100") {
    const step =
      fieldId && isUsmleFieldId(fieldId)
        ? usmleStepDefinition(fieldId)?.shortName
        : null;
    return step ? `${step} Self-Assessment` : "USMLE Self-Assessment";
  }
  if (preset === "full") return `${EXAM_CATALOG[examSlug].shortName} Full-Length Exam`;
  return `${option.questionCount} Question Practice Test`;
}

/** Deep-link into the USMLE 100-Q self-assessment form (practice coverage only). */
export function usmleSelfAssessmentHref(opts?: {
  fieldId?: string;
  autostart?: boolean;
}): string {
  return fullExamLaunchHref("usmle", {
    mode: "100",
    timed: true,
    autostart: opts?.autostart ?? false,
  });
}

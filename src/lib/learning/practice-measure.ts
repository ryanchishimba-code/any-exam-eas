import type { ServedBankStats } from "@/lib/learning/served-bank-stats";

/**
 * Single source of truth for the student practice measure.
 *
 * Pure functions only. Callers pass saved answers and blueprint weights.
 * The result is a 0–100 practice score plus three goals. It is not a
 * pass prediction, and it never turns an unscored check into 50.
 */

export const PRACTICE_GOALS_TOTAL = 3;
export const PRACTICE_MIN_ANSWERS = 40;
/** Answers required in each blueprint area before a confident number is shown. */
export const AREA_MIN_ANSWERS = 5;
export const DOMAIN_DEPTH_MIN = 8;
export const COVERAGE_GOAL_PCT = 60;
export const ACCURACY_GOAL_PCT = 70;
export const REMEDIATION_GOAL_PCT = 85;
export const REMEDIATION_MAX_OPEN = 4;
export const HIGH_WEIGHT_PCT = 10;
export const DECAY_HALF_LIFE_DAYS = 60;
/** Score ceiling until the answer minimum is met. Blocks a high number from a tiny sample. */
export const TINY_SAMPLE_SCORE_CAP = 74;
/** Shown instead of a percent until every blueprint area has enough answers. */
export const BUILDING_ESTIMATE_LABEL = "Building your estimate";

export const PRACTICE_MEASURE_DISCLAIMER = "A practice measure, not a pass prediction.";

const SCORE_COVERAGE_WEIGHT = 0.5;
const SCORE_ACCURACY_WEIGHT = 0.35;
const SCORE_REMEDIATION_WEIGHT = 0.15;
const FRESH_DECAY_FLOOR = 0.5;
const MS_DAY = 86_400_000;

export type PracticeDifficulty = number | string | null | undefined;

export type PracticeAnswer = {
  questionId: string | null;
  boardId: string;
  domainId: string | null;
  correct: boolean;
  createdAt: string;
  difficulty?: PracticeDifficulty;
  format?: string | null;
  hidden?: boolean;
  deleted?: boolean;
  /** True when the bank row is flagged or rejected. Those answers do not count. */
  flagged?: boolean;
  /** False when the bank row was retired or hidden. Undefined means unknown and still counts. */
  active?: boolean;
};

export type PracticeDomainInput = {
  id: string;
  label: string;
  blueprintWeightPct: number;
  href?: string;
};

export type PracticeDomainAttempt = {
  domainId: string;
  attempts: number;
  correct: number;
};

export type PracticeMeasureInput = {
  boardId: string;
  now: string;
  domains: PracticeDomainInput[];
  /**
   * Answer rows for this student. Null or omitted falls back to domain
   * totals. An empty array means no countable rows were loaded.
   */
  answers?: PracticeAnswer[] | null;
  domainAttempts?: PracticeDomainAttempt[];
  recentAccuracyPct?: number;
  recentAnswerCount?: number;
  openIncorrect: number | null;
  totalAttempts?: number;
  /** Present only so callers can prove an unscored check adds nothing. */
  readinessCheck?: { scored?: boolean; level?: string | null } | null;
  /**
   * Current served bank. When set, each area's denominator and the neutral
   * difficulty weight come from it, including blueprint areas the caller omitted.
   */
  servedBank?: ServedBankStats | null;
};

export type PracticeGoalId = "coverage" | "recent_accuracy" | "remediation";

export type PracticeGoal = {
  id: PracticeGoalId;
  label: string;
  met: boolean;
  progressPct: number;
  valueLabel: string;
  detail: string;
  badge: string;
  nextStep: string;
};

export type PracticeDomainDepth = {
  id: string;
  label: string;
  blueprintWeightPct: number;
  /** 0–100. Full only after the per-domain answer minimum, with old answers decayed. */
  depthPct: number;
  answerCredit: number;
  /** Served questions in this area, or the cold-start minimum when the bank snapshot is missing. */
  denominator: number;
  href?: string;
};

export type PracticeNextArea = {
  id: string;
  label: string;
  href?: string;
  answers: number;
  /** Null until this area has an answer. */
  accuracyPct: number | null;
};

export type PracticeMeasure = {
  boardId: string;
  score: number;
  /** False until the answer minimum and every blueprint area has enough answers. */
  scoreReleased: boolean;
  /** Set while the percent stays hidden. */
  estimateLabel: typeof BUILDING_ESTIMATE_LABEL | null;
  /** Inclusive bounds on the practice score. Null while the estimate is still building. */
  confidenceLow: number | null;
  confidenceHigh: number | null;
  goalsMet: number;
  goalsTotal: typeof PRACTICE_GOALS_TOTAL;
  headline: string;
  disclaimer: string;
  sampleCount: number;
  sampleNote: string | null;
  coveragePct: number;
  accuracyPct: number;
  remediationPct: number;
  criteria: PracticeGoal[];
  domains: PracticeDomainDepth[];
  /** Weakest blueprint areas to practice next. At most three. */
  nextAreas: PracticeNextArea[];
  nextLine: string | null;
};

export function practiceGoalsHeadline(goalsMet: number): string {
  const met = clampInt(goalsMet, 0, PRACTICE_GOALS_TOTAL);
  return `${met} of ${PRACTICE_GOALS_TOTAL} practice goals met`;
}

/** One line for the weakest blueprint areas. Null when none need practice. */
export function nextPracticeLine(areas: Array<{ label: string }>): string | null {
  const labels = areas.map((area) => area.label.trim()).filter((label) => label.length > 0).slice(0, 3);
  if (labels.length === 0) return null;
  if (labels.length === 1) return `Practice ${labels[0]} next.`;
  if (labels.length === 2) return `Practice ${labels[0]} and ${labels[1]} next.`;
  return `Practice ${labels[0]}, ${labels[1]}, and ${labels[2]} next.`;
}

/** Library and other short labels. A short sample never prints a percent. */
export function formatPracticeProgress(score: number, answerCount: number): string {
  if (Math.max(0, Math.round(answerCount) || 0) < PRACTICE_MIN_ANSWERS) {
    return BUILDING_ESTIMATE_LABEL;
  }
  return `${clampScore(score)}%`;
}

export function needMoreAnswers(have: number, minimum = PRACTICE_MIN_ANSWERS): string {
  const missing = Math.max(0, minimum - Math.max(0, Math.round(have) || 0));
  if (missing === 1) return "Need 1 more answer.";
  return `Need ${missing} more answers.`;
}

/**
 * Points a scored readiness check may contribute. An unscored or insufficient
 * check contributes nothing — never a placeholder 50.
 */
export function readinessCheckPoints(
  level: string | null | undefined,
  scored = true
): number | null {
  if (!scored) return null;
  switch (level) {
    case "on_track":
      return 88;
    case "getting_close":
      return 62;
    case "not_yet":
      return 38;
    default:
      return null;
  }
}

/** NGN, SATA, and standard items all count. Nothing in this measure drops a format. */
export function practiceFormatCounts(format: string | null | undefined): boolean {
  void format;
  return true;
}

/**
 * Stored difficulty, or `neutral` when the row has none yet.
 * `neutral` is the served bank's mean difficulty (1 when the bank has no ratings).
 * Easy/medium/hard words are not a fixed scale.
 */
export function difficultyWeight(value: PracticeDifficulty, neutral = 1): number {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return neutral > 0 ? neutral : 1;
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return neutral > 0 ? neutral : 1;
}

/** Newer answers count more. A date in the future counts as now. Unparseable dates count as zero. */
export function decayWeight(createdAt: string, now: string): number {
  const at = Date.parse(createdAt);
  const today = Date.parse(now);
  if (!Number.isFinite(at) || !Number.isFinite(today)) return 0;
  const ageDays = Math.max(0, (today - at) / MS_DAY);
  return 0.5 ** (ageDays / DECAY_HALF_LIFE_DAYS);
}

export function outlineCoveragePct(
  domains: Array<{ blueprintWeightPct: number; answerCredit: number; denominator?: number }>,
  minimum = DOMAIN_DEPTH_MIN
): number {
  const weight = domains.reduce((sum, domain) => sum + Math.max(0, domain.blueprintWeightPct), 0);
  if (weight <= 0) return 0;
  const credit = domains.reduce((sum, domain) => {
    const share = Math.max(0, domain.blueprintWeightPct);
    const denominator = domain.denominator ?? minimum;
    if (denominator <= 0) return sum;
    const depth = Math.min(1, Math.max(0, domain.answerCredit) / denominator);
    return sum + share * depth;
  }, 0);
  return clampScore((credit / weight) * 100);
}

export function remediationProgressPct(totalAttempts: number, openIncorrect: number): number {
  const total = Math.max(0, Math.round(totalAttempts) || 0);
  if (total <= 0) return 0;
  const open = Math.min(total, Math.max(0, Math.round(openIncorrect) || 0));
  return clampScore((1 - open / total) * 100);
}

export function practiceScoreFromParts(input: {
  coveragePct: number;
  accuracyPct: number;
  remediationPct: number;
  sampleCount: number;
}): number {
  const coverage = clampPct(input.coveragePct);
  const accuracy = clampPct(input.accuracyPct);
  const remediation = clampPct(input.remediationPct);
  const raw =
    coverage * SCORE_COVERAGE_WEIGHT +
    accuracy * SCORE_ACCURACY_WEIGHT +
    remediation * SCORE_REMEDIATION_WEIGHT;
  const sample = Math.max(0, Math.round(input.sampleCount) || 0);
  const ceiling =
    sample >= PRACTICE_MIN_ANSWERS
      ? 100
      : sample <= 0
        ? 0
        : Math.min(
            TINY_SAMPLE_SCORE_CAP,
            Math.round((sample / PRACTICE_MIN_ANSWERS) * TINY_SAMPLE_SCORE_CAP)
          );
  return clampScore(Math.min(raw, ceiling));
}

type CountedAnswer = {
  domainId: string | null;
  correct: boolean;
  createdAt: string;
  difficulty: PracticeDifficulty;
  decay: number;
  difficultyWeight: number;
};

export function buildPracticeMeasure(input: PracticeMeasureInput): PracticeMeasure {
  const boardId = input.boardId;
  const now = input.now;
  const neutralDifficulty = input.servedBank?.neutralDifficultyWeight ?? 1;
  const domains = domainsForMeasure(input);
  const denominators = denominatorByDomain(domains, input.servedBank);
  const counted =
    input.answers == null
      ? null
      : countAnswers(
          input.answers.filter((answer) => answer.boardId === boardId),
          now,
          neutralDifficulty
        );

  const domainCredit = new Map<string, number>();
  for (const domain of domains) domainCredit.set(domain.id, 0);

  let accuracyPct = 0;
  let weightedAccuracyPct = 0;
  let sampleCount = 0;
  let answerTotal = 0;
  let plainCorrect = 0;
  const areaAnswered = new Map<string, { answered: number; correct: number }>();

  if (counted) {
    let weightedCorrect = 0;
    let weightedTotal = 0;
    const weightShare = new Map(domains.map((domain) => [domain.id, domain.blueprintWeightPct]));
    for (const answer of counted) {
      const share = answer.domainId ? (weightShare.get(answer.domainId) ?? 0) : 0;
      const weight = answer.decay * answer.difficultyWeight * share;
      if (share > 0) {
        weightedTotal += weight;
        if (answer.correct) weightedCorrect += weight;
      }
      if (answer.correct) plainCorrect += 1;
      if (answer.decay >= FRESH_DECAY_FLOOR) sampleCount += 1;
      answerTotal += 1;
      if (answer.domainId) {
        const bucket = areaAnswered.get(answer.domainId) ?? { answered: 0, correct: 0 };
        bucket.answered += 1;
        if (answer.correct) bucket.correct += 1;
        areaAnswered.set(answer.domainId, bucket);
      }
      if (!answer.domainId || !domainCredit.has(answer.domainId)) continue;
      domainCredit.set(
        answer.domainId,
        (domainCredit.get(answer.domainId) ?? 0) + answer.decay
      );
    }
    weightedAccuracyPct = weightedTotal > 0 ? clampScore((weightedCorrect / weightedTotal) * 100) : 0;
    // The number labeled "accuracy" is correct ÷ answers. Blueprint weight,
    // difficulty, and recency weight the composite score, not this percent.
    accuracyPct = counted.length > 0 ? clampPct((plainCorrect / counted.length) * 100) : 0;
  } else {
    for (const row of input.domainAttempts ?? []) {
      const attempts = Math.max(0, Math.round(row.attempts) || 0);
      const correct = Math.max(0, Math.min(attempts, Math.round(row.correct) || 0));
      if (attempts > 0) {
        areaAnswered.set(row.domainId, { answered: attempts, correct });
      }
      if (!domainCredit.has(row.domainId)) continue;
      domainCredit.set(row.domainId, (domainCredit.get(row.domainId) ?? 0) + attempts);
      answerTotal += attempts;
    }
    const declaredTotal = Math.max(0, Math.round(input.totalAttempts ?? 0) || 0);
    sampleCount = declaredTotal > 0 ? declaredTotal : answerTotal;
    const recentCount =
      input.recentAnswerCount == null
        ? sampleCount
        : Math.max(0, Math.round(input.recentAnswerCount) || 0);
    accuracyPct = recentCount > 0 ? clampPct(input.recentAccuracyPct ?? 0) : 0;
    let weightedCorrect = 0;
    let weightedTotal = 0;
    for (const domain of domains) {
      const stats = areaAnswered.get(domain.id);
      if (!stats || stats.answered <= 0 || domain.blueprintWeightPct <= 0) continue;
      weightedCorrect += stats.correct * domain.blueprintWeightPct;
      weightedTotal += stats.answered * domain.blueprintWeightPct;
    }
    weightedAccuracyPct =
      weightedTotal > 0 ? clampScore((weightedCorrect / weightedTotal) * 100) : accuracyPct;
    plainCorrect = Math.round((accuracyPct / 100) * sampleCount);
    answerTotal = Math.max(answerTotal, sampleCount);
  }

  const depth: PracticeDomainDepth[] = domains.map((domain) => {
    const credit = domainCredit.get(domain.id) ?? 0;
    const denominator = denominators.get(domain.id) ?? 0;
    const depthPct =
      denominator > 0 ? clampScore(Math.min(1, credit / denominator) * 100) : 0;
    return {
      id: domain.id,
      label: domain.label,
      blueprintWeightPct: domain.blueprintWeightPct,
      depthPct,
      answerCredit: roundCredit(credit),
      denominator,
      href: domain.href,
    };
  });

  const coveragePct = outlineCoveragePct(
    depth.map((domain) => ({
      blueprintWeightPct: domain.blueprintWeightPct,
      answerCredit: domain.answerCredit,
      denominator: domain.denominator,
    }))
  );

  const openKnown = input.openIncorrect != null && Number.isFinite(input.openIncorrect);
  const openIncorrect = openKnown ? Math.max(0, Math.round(input.openIncorrect ?? 0)) : 0;
  const remediationBase = Math.max(answerTotal, sampleCount);
  const remediationPct = openKnown ? remediationProgressPct(remediationBase, openIncorrect) : 0;

  const sampleShort = sampleCount < PRACTICE_MIN_ANSWERS;
  const heavyShort = depth.filter(
    (domain) =>
      domain.blueprintWeightPct >= HIGH_WEIGHT_PCT &&
      (domain.denominator <= 0 || domain.answerCredit + 1e-9 < domain.denominator)
  );
  const coverageMath =
    domains.length > 0 && coveragePct >= COVERAGE_GOAL_PCT && heavyShort.length === 0;
  const accuracySample =
    counted != null
      ? sampleCount
      : input.recentAnswerCount == null
        ? sampleCount
        : Math.max(0, Math.round(input.recentAnswerCount) || 0);
  const accuracyMath = accuracySample >= PRACTICE_MIN_ANSWERS && accuracyPct >= ACCURACY_GOAL_PCT;
  const remediationMath =
    openKnown &&
    remediationPct >= REMEDIATION_GOAL_PCT &&
    openIncorrect <= REMEDIATION_MAX_OPEN;

  const coverageMet = !sampleShort && coverageMath;
  const accuracyMet = !sampleShort && accuracyMath;
  const remediationMet = !sampleShort && remediationMath;
  const goalsMet = [coverageMet, accuracyMet, remediationMet].filter(Boolean).length;

  const criteria: PracticeGoal[] = [
    coverageGoal({
      met: coverageMet,
      coveragePct,
      heavyShort,
      sampleShort,
      sampleCount,
    }),
    accuracyGoal({
      met: accuracyMet,
      accuracyPct,
      accuracySample,
    }),
    remediationGoal({
      met: remediationMet,
      openKnown,
      openIncorrect,
      remediationPct,
      sampleShort,
      sampleCount,
    }),
  ];

  const score = practiceScoreFromParts({
    coveragePct,
    accuracyPct: weightedAccuracyPct,
    remediationPct,
    sampleCount,
  });
  const release = releaseEstimate({
    domains,
    areaAnswered,
    sampleCount,
    score,
    coveragePct,
    weightedAccuracyPct,
    remediationPct,
    countedN: counted ? counted.length : sampleCount,
  });

  return {
    boardId,
    score,
    scoreReleased: release.scoreReleased,
    estimateLabel: release.estimateLabel,
    confidenceLow: release.confidenceLow,
    confidenceHigh: release.confidenceHigh,
    goalsMet,
    goalsTotal: PRACTICE_GOALS_TOTAL,
    headline: practiceGoalsHeadline(goalsMet),
    disclaimer: PRACTICE_MEASURE_DISCLAIMER,
    sampleCount,
    sampleNote: release.sampleNote,
    coveragePct,
    accuracyPct,
    remediationPct,
    criteria,
    domains: depth,
    nextAreas: release.nextAreas,
    nextLine: release.nextLine,
  };
}

function releaseEstimate(input: {
  domains: PracticeDomainInput[];
  areaAnswered: Map<string, { answered: number; correct: number }>;
  sampleCount: number;
  score: number;
  coveragePct: number;
  weightedAccuracyPct: number;
  remediationPct: number;
  countedN: number;
}): {
  scoreReleased: boolean;
  estimateLabel: typeof BUILDING_ESTIMATE_LABEL | null;
  confidenceLow: number | null;
  confidenceHigh: number | null;
  sampleNote: string | null;
  nextAreas: PracticeNextArea[];
  nextLine: string | null;
} {
  const weighted = input.domains.filter((domain) => domain.blueprintWeightPct > 0);
  const short = weighted
    .filter((domain) => (input.areaAnswered.get(domain.id)?.answered ?? 0) < AREA_MIN_ANSWERS)
    .sort((a, b) => b.blueprintWeightPct - a.blueprintWeightPct || a.label.localeCompare(b.label));
  const sampleShort = input.sampleCount < PRACTICE_MIN_ANSWERS;
  const scoreReleased = weighted.length > 0 && !sampleShort && short.length === 0;
  const nextAreas = rankNextAreas(weighted, input.areaAnswered);
  const bounds = scoreReleased
    ? confidenceBounds({
        score: input.score,
        coveragePct: input.coveragePct,
        accuracyPct: input.weightedAccuracyPct,
        remediationPct: input.remediationPct,
        sampleCount: input.sampleCount,
        countedN: input.countedN,
      })
    : null;

  return {
    scoreReleased,
    estimateLabel: scoreReleased ? null : BUILDING_ESTIMATE_LABEL,
    confidenceLow: bounds?.low ?? null,
    confidenceHigh: bounds?.high ?? null,
    sampleNote: scoreReleased ? null : buildingSampleNote(input.sampleCount, short, input.areaAnswered),
    nextAreas,
    nextLine: nextPracticeLine(nextAreas),
  };
}

function buildingSampleNote(
  sampleCount: number,
  short: PracticeDomainInput[],
  areaAnswered: Map<string, { answered: number; correct: number }>
): string {
  if (sampleCount < PRACTICE_MIN_ANSWERS) return needMoreAnswers(sampleCount);
  const first = short[0];
  if (!first) return "Answer questions across the outline.";
  const have = areaAnswered.get(first.id)?.answered ?? 0;
  const missing = Math.max(1, AREA_MIN_ANSWERS - have);
  if (short.length === 1) {
    return missing === 1
      ? `Need 1 more answer in ${first.label}.`
      : `Need ${missing} more answers in ${first.label}.`;
  }
  return `Need more answers in ${first.label} and ${short[1]!.label}.`;
}

function rankNextAreas(
  domains: PracticeDomainInput[],
  areaAnswered: Map<string, { answered: number; correct: number }>
): PracticeNextArea[] {
  return domains
    .map((domain) => {
      const stats = areaAnswered.get(domain.id) ?? { answered: 0, correct: 0 };
      const accuracyPct =
        stats.answered > 0 ? clampScore((stats.correct / stats.answered) * 100) : null;
      const short = stats.answered < AREA_MIN_ANSWERS;
      const urgency = short
        ? 1000 + domain.blueprintWeightPct
        : domain.blueprintWeightPct * (100 - (accuracyPct ?? 0));
      return { domain, stats, accuracyPct, short, urgency };
    })
    .filter((row) => row.short || (row.accuracyPct != null && row.accuracyPct < ACCURACY_GOAL_PCT))
    .sort(
      (a, b) =>
        b.urgency - a.urgency ||
        b.domain.blueprintWeightPct - a.domain.blueprintWeightPct ||
        a.domain.label.localeCompare(b.domain.label)
    )
    .slice(0, 3)
    .map((row) => ({
      id: row.domain.id,
      label: row.domain.label,
      href: row.domain.href,
      answers: row.stats.answered,
      accuracyPct: row.accuracyPct,
    }));
}

/** 80% Wilson interval on recent accuracy, mapped through the same score formula. */
function confidenceBounds(input: {
  score: number;
  coveragePct: number;
  accuracyPct: number;
  remediationPct: number;
  sampleCount: number;
  countedN: number;
}): { low: number; high: number } | null {
  const n = Math.max(0, Math.round(input.countedN) || 0);
  if (n <= 0 || input.sampleCount < PRACTICE_MIN_ANSWERS) return null;
  const wilson = wilsonPercent(input.accuracyPct, n);
  const low = practiceScoreFromParts({
    coveragePct: input.coveragePct,
    accuracyPct: wilson.low,
    remediationPct: input.remediationPct,
    sampleCount: input.sampleCount,
  });
  const high = practiceScoreFromParts({
    coveragePct: input.coveragePct,
    accuracyPct: wilson.high,
    remediationPct: input.remediationPct,
    sampleCount: input.sampleCount,
  });
  return {
    low: Math.min(input.score, low),
    high: Math.max(input.score, high),
  };
}

function wilsonPercent(percent: number, n: number): { low: number; high: number } {
  const z = 1.2815515655446004;
  const p = clampPct(percent) / 100;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return {
    low: clampPct((center - margin) * 100),
    high: clampPct((center + margin) * 100),
  };
}

function coverageGoal(input: {
  met: boolean;
  coveragePct: number;
  heavyShort: PracticeDomainDepth[];
  sampleShort: boolean;
  sampleCount: number;
}): PracticeGoal {
  const next = input.heavyShort[0];
  const remaining = next
    ? next.denominator <= 0
      ? 0
      : Math.max(1, Math.ceil(next.denominator - next.answerCredit))
    : 0;
  const specific = next
    ? next.denominator <= 0
      ? `No served questions in ${next.label} yet.`
      : `Answer ${remaining} more question${remaining === 1 ? "" : "s"} in ${next.label}.`
    : `Answer questions across more of the outline. Coverage is ${input.coveragePct}%. The goal is ${COVERAGE_GOAL_PCT}%.`;
  return {
    id: "coverage",
    label: `Outline coverage · ${COVERAGE_GOAL_PCT}%`,
    met: input.met,
    progressPct: input.coveragePct,
    valueLabel: `${input.coveragePct}%`,
    detail: `Each outline area counts only in proportion to the questions currently served there. Areas the exam emphasizes more need that full set. Coverage is ${input.coveragePct}%.`,
    badge: input.met ? "Met" : input.sampleShort ? needMoreAnswers(input.sampleCount) : "Not met",
    nextStep: input.met
      ? "Keep a mixed set so this outline goal stays met."
      : input.sampleShort
        ? needMoreAnswers(input.sampleCount)
        : specific,
  };
}

function accuracyGoal(input: {
  met: boolean;
  accuracyPct: number;
  accuracySample: number;
}): PracticeGoal {
  const windowShort = input.accuracySample < PRACTICE_MIN_ANSWERS;
  const next = windowShort
    ? needMoreAnswers(input.accuracySample)
    : `Recent accuracy is ${input.accuracyPct}%. Retry missed questions until it reaches ${ACCURACY_GOAL_PCT}%.`;
  return {
    id: "recent_accuracy",
    label: `Recent accuracy · ${ACCURACY_GOAL_PCT}%`,
    met: input.met,
    progressPct: input.accuracyPct,
    valueLabel: `${input.accuracyPct}%`,
    detail:
      "Harder items count more when a difficulty is saved. NGN and SATA items count. Older answers fade. Missing difficulty counts as a normal item.",
    badge: input.met ? "Met" : windowShort ? needMoreAnswers(input.accuracySample) : "Not met",
    nextStep: input.met ? "Keep the recent set near the goal." : next,
  };
}

function remediationGoal(input: {
  met: boolean;
  openKnown: boolean;
  openIncorrect: number;
  remediationPct: number;
  sampleShort: boolean;
  sampleCount: number;
}): PracticeGoal {
  const next = !input.openKnown
    ? "Open questions could not be counted on this load. Check the review list."
    : input.openIncorrect > REMEDIATION_MAX_OPEN
      ? `Retry ${input.openIncorrect} open questions.`
      : `Retry missed questions until reviewed work reaches ${REMEDIATION_GOAL_PCT}%.`;
  return {
    id: "remediation",
    label: `Reviewed misses · ${REMEDIATION_GOAL_PCT}%`,
    met: input.met,
    progressPct: input.openKnown ? input.remediationPct : 0,
    valueLabel: input.openKnown ? `${input.remediationPct}% · ${input.openIncorrect} open` : "—",
    detail: input.openKnown
      ? `${input.openIncorrect} missed question${input.openIncorrect === 1 ? "" : "s"} still ${input.openIncorrect === 1 ? "needs" : "need"} a correct retry. The goal is ${REMEDIATION_GOAL_PCT}% reviewed with at most ${REMEDIATION_MAX_OPEN} still open.`
      : "Open questions could not be counted on this load.",
    badge: input.met ? "Met" : input.sampleShort ? needMoreAnswers(input.sampleCount) : "Not met",
    nextStep: input.met
      ? "Retry a miss soon so it does not stay open."
      : input.sampleShort
        ? needMoreAnswers(input.sampleCount)
        : next,
  };
}

function domainsForMeasure(input: PracticeMeasureInput): PracticeDomainInput[] {
  if (!input.servedBank) return normalizeDomains(input.domains);
  const hrefs = new Map(input.domains.map((domain) => [domain.id, domain.href]));
  return normalizeDomains(
    input.servedBank.domains.map((domain) => ({
      id: domain.id,
      label: domain.label,
      blueprintWeightPct: domain.blueprintWeightPct,
      href: hrefs.get(domain.id),
    }))
  );
}

function denominatorByDomain(
  domains: PracticeDomainInput[],
  servedBank: ServedBankStats | null | undefined
): Map<string, number> {
  const served = new Map((servedBank?.domains ?? []).map((domain) => [domain.id, domain.servedCount]));
  const denominators = new Map<string, number>();
  for (const domain of domains) {
    denominators.set(domain.id, servedBank ? (served.get(domain.id) ?? 0) : DOMAIN_DEPTH_MIN);
  }
  return denominators;
}

function countAnswers(answers: PracticeAnswer[], now: string, neutralDifficulty: number): CountedAnswer[] {
  const latest = new Map<string, PracticeAnswer>();
  for (const answer of answers) {
    if (!answerEligible(answer)) continue;
    if (!practiceFormatCounts(answer.format)) continue;
    const id = answer.questionId!.trim();
    const prev = latest.get(id);
    if (!prev || Date.parse(answer.createdAt) >= Date.parse(prev.createdAt)) {
      latest.set(id, answer);
    }
  }
  return [...latest.values()].map((answer) => ({
    domainId: answer.domainId,
    correct: answer.correct,
    createdAt: answer.createdAt,
    difficulty: answer.difficulty,
    decay: decayWeight(answer.createdAt, now),
    difficultyWeight: difficultyWeight(answer.difficulty, neutralDifficulty),
  }));
}

function answerEligible(answer: PracticeAnswer): boolean {
  if (answer.hidden || answer.deleted || answer.flagged || answer.active === false) return false;
  const id = answer.questionId?.trim() ?? "";
  return id.length > 0;
}

function normalizeDomains(domains: PracticeDomainInput[]): PracticeDomainInput[] {
  const seen = new Set<string>();
  const rows: PracticeDomainInput[] = [];
  for (const domain of domains) {
    const id = domain.id.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    rows.push({
      id,
      label: domain.label.trim() || id,
      blueprintWeightPct: Math.max(0, domain.blueprintWeightPct),
      href: domain.href,
    });
  }
  return rows;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value) || 0));
}

function roundCredit(value: number): number {
  return Math.round(value * 1000) / 1000;
}

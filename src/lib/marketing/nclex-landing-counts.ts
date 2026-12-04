/**
 * Numbers on /nclex.
 *
 * The question total is the student serve gate: active, qaPassed, and
 * `studentEligibleAndSql()` (hidden, retired, and flagged-out rows stay out).
 * Published NGN cases and standalones use the same catalog filter students
 * are served. Both reads share a five-minute cache, the same window as the
 * page's ISR, so a new case is not stuck on the hour-long marketing snapshot.
 */
import { unstable_cache } from "next/cache";
import { studentEligibleAndSql } from "@/lib/exam-prep/student-eligibility-sql";
import {
  boardQuestionUnits,
  emptyClinicalExtra,
  type BoardQuestionUnits,
  type ClinicalQuestionExtra,
} from "@/lib/counts";
import { sqlQuery } from "@/lib/db";
import { ACTIVE_INVENTORY_CACHE_TAG } from "@/lib/inventory/active-inventory-cache";
import {
  applyLiveBankItemCount,
  LIVE_BOARD_COUNT_QUERY_TIMEOUT_MS,
} from "@/lib/marketing/live-board-counts";

/** Matches `revalidate` on /nclex. Next requires that page value to be a literal. */
export const NCLEX_LANDING_COUNT_REVALIDATE_SECONDS = 300;

export type NclexLandingCounts = {
  servedQuestions: number;
  /** Null when the catalog read failed. Callers keep the previous NGN figures. */
  clinical: ClinicalQuestionExtra | null;
};

type CountRow = { count?: unknown };

function servedCountFromRows(rows: readonly CountRow[]): number {
  const raw = rows[0]?.count;
  const count = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(count) || count <= 0) return 0;
  return Math.floor(count);
}

export function applyNclexLandingCounts(
  units: BoardQuestionUnits,
  counts: NclexLandingCounts
): BoardQuestionUnits {
  const withBank = applyLiveBankItemCount(units, counts.servedQuestions);
  const clinical = counts.clinical;
  if (!clinical) return withBank;
  if (clinical.standaloneNgn <= 0 && clinical.caseStudies <= 0 && clinical.caseItems <= 0) {
    return withBank;
  }
  return {
    ...withBank,
    standaloneNgn: clinical.standaloneNgn,
    caseStudies: clinical.caseStudies,
    caseItems: clinical.caseItems,
  };
}

export function nclexUnitsFromLandingCounts(counts: NclexLandingCounts): BoardQuestionUnits {
  const clinical = counts.clinical ?? emptyClinicalExtra();
  return boardQuestionUnits({
    slug: "nclex",
    bankItems: counts.servedQuestions,
    formats: { mcq: counts.servedQuestions, ngn: 0, case: 0 },
    clinical,
  });
}

async function readNclexLandingCounts(): Promise<NclexLandingCounts> {
  const { loadClinicalExtrasOverHttp } = await import("@/lib/marketing/clinical-extra-http");
  const [rows, clinicalResult] = await Promise.all([
    sqlQuery<CountRow[]>(
      `
      SELECT COUNT(*)::int AS count
      FROM "QuestionBankItem"
      WHERE "fieldId" = 'nursing'
        AND active = true
        AND "qaPassed" = true
        ${studentEligibleAndSql()}
      `,
      [],
      { timeoutMs: LIVE_BOARD_COUNT_QUERY_TIMEOUT_MS }
    ),
    loadClinicalExtrasOverHttp().then(
      (extras) => extras.nclex ?? null,
      (error: unknown) => {
        console.error("[nclex] published catalog count failed:", error);
        return null;
      }
    ),
  ]);
  const servedQuestions = servedCountFromRows(Array.isArray(rows) ? rows : []);
  if (servedQuestions <= 0) {
    throw new Error("nclex served count unavailable");
  }
  return { servedQuestions, clinical: clinicalResult };
}

const readCachedNclexLandingCounts = unstable_cache(
  readNclexLandingCounts,
  ["nclex-landing-served-counts-v1"],
  {
    revalidate: NCLEX_LANDING_COUNT_REVALIDATE_SECONDS,
    tags: [ACTIVE_INVENTORY_CACHE_TAG],
  }
);

/** Null when the serve-gate count did not finish. The page keeps its previous units. */
export async function loadNclexLandingCounts(): Promise<NclexLandingCounts | null> {
  try {
    return await readCachedNclexLandingCounts();
  } catch (error) {
    console.error("[nclex] landing count lookup failed:", error);
    return null;
  }
}

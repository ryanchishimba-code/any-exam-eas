/**
 * Numbers on /nclex.
 *
 * The question total is `countActiveQuestions("nursing")`: the same
 * active, qaPassed, and student-eligibility query the question bank uses
 * to serve a practice set. Published NGN stays on the catalog read.
 * Both share a five-minute cache,
 * the same window as the page.
 */
import { unstable_cache } from "next/cache";
import {
  boardQuestionUnits,
  emptyClinicalExtra,
  type BoardQuestionUnits,
  type ClinicalQuestionExtra,
} from "@/lib/counts";
import { ACTIVE_INVENTORY_CACHE_TAG } from "@/lib/inventory/active-inventory-cache";
import { applyLiveBankItemCount } from "@/lib/marketing/live-board-counts";

/** Matches `revalidate` on /nclex. Next requires that page value to be a literal. */
export const NCLEX_LANDING_COUNT_REVALIDATE_SECONDS = 300;

export type NclexLandingCounts = {
  servedQuestions: number;
  /** Null when the catalog read failed. Callers keep the previous NGN figures. */
  clinical: ClinicalQuestionExtra | null;
};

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
  const { countActiveQuestions } = await import("@/lib/question-bank-db");
  const { loadClinicalExtrasOverHttp } = await import("@/lib/marketing/clinical-extra-http");
  const [servedQuestions, clinicalResult] = await Promise.all([
    countActiveQuestions("nursing"),
    loadClinicalExtrasOverHttp().then(
      (extras) => extras.nclex ?? null,
      (error: unknown) => {
        console.error("[nclex] published catalog count failed:", error);
        return null;
      }
    ),
  ]);
  if (!Number.isFinite(servedQuestions) || servedQuestions <= 0) {
    throw new Error("nclex served count unavailable");
  }
  return { servedQuestions, clinical: clinicalResult };
}

const readCachedNclexLandingCounts = unstable_cache(
  readNclexLandingCounts,
  ["nclex-landing-served-counts-v2"],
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

/**
 * Question counts on /pricing.
 *
 * NCLEX uses `countActiveQuestions("nursing")`, the same read /nclex renders
 * through `loadNclexLandingCounts`. The other boards use
 * `loadLiveBoardQuestionCounts`, the same read their board pages render.
 * The marketing snapshot is only a fallback when that read did not finish.
 * Published NGN catalog items are not QuestionBankItem rows and are not added.
 */
import {
  COUNT_BOARD_SLUGS,
  formatBoardQuestionSentence,
  formatExactQuestionCount,
  formatRoundedDownQuestionCount,
  type CountBoardSlug,
} from "@/lib/counts";
import {
  liveBankItemCount,
  type LiveBoardQuestionCounts,
} from "@/lib/marketing/live-board-counts";
import type { LandingExamCountDisplay } from "@/lib/marketing/question-bank-counts";

export type PricingPageCountView = {
  /** Exact sum of the six board rows. Empty when every board is unknown. */
  exactLabel: string;
  /** Floor of that sum, for the document head. Empty when the sum is unknown. */
  staticLabel: string;
  exams: LandingExamCountDisplay[];
};

const BOARD_SLUGS: readonly string[] = COUNT_BOARD_SLUGS;

function isCountBoardSlug(slug: string): slug is CountBoardSlug {
  return BOARD_SLUGS.includes(slug);
}

function positiveCount(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  return Math.floor(value);
}

/**
 * Served-gate total for one board. NCLEX prefers the /nclex read even when
 * the hourly field query still has the previous total.
 */
export function pricingBoardServedCount(
  slug: string,
  snapshotServed: number,
  input: {
    nclexServed: number | null;
    live: LiveBoardQuestionCounts | null;
  }
): number {
  if (slug === "nclex") {
    const fromNclexPage = positiveCount(input.nclexServed);
    if (fromNclexPage != null) return fromNclexPage;
  }
  if (input.live && isCountBoardSlug(slug)) {
    const fromBoardPage = positiveCount(liveBankItemCount(input.live, slug));
    if (fromBoardPage != null) return fromBoardPage;
  }
  return positiveCount(snapshotServed) ?? 0;
}

function examWithServed(exam: LandingExamCountDisplay, served: number): LandingExamCountDisplay {
  if (served <= 0) {
    return {
      ...exam,
      served: 0,
      countLabel: "",
      sentence: "",
      questionsLabel: "",
      roundedDown: "",
    };
  }
  if (served === exam.served && exam.countLabel) return exam;
  const sentence = formatBoardQuestionSentence({ bankItems: served });
  return {
    ...exam,
    served,
    countLabel: formatExactQuestionCount(served),
    roundedDown: formatRoundedDownQuestionCount(served),
    sentence,
    questionsLabel: sentence,
  };
}

export function pricingPageCountView(input: {
  exams: LandingExamCountDisplay[];
  /** `loadNclexLandingCounts().servedQuestions`. Null when that read failed. */
  nclexServed: number | null;
  /** `loadLiveBoardQuestionCounts()`. Null when that read failed. */
  live: LiveBoardQuestionCounts | null;
}): PricingPageCountView {
  const exams = input.exams.map((exam) =>
    examWithServed(
      exam,
      pricingBoardServedCount(exam.slug, exam.served, {
        nclexServed: input.nclexServed,
        live: input.live,
      })
    )
  );
  const totalServed = exams.reduce((sum, exam) => sum + exam.served, 0);
  return {
    exams,
    exactLabel: totalServed > 0 ? formatExactQuestionCount(totalServed) : "",
    staticLabel: totalServed > 0 ? formatRoundedDownQuestionCount(totalServed) : "",
  };
}

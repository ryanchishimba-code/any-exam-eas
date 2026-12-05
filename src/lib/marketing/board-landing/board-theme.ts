import type { ExamSeoKey } from "@/lib/seo/exam-config";
import { TRIAL_DAYS } from "@/lib/billing-config";
import { formatMonthlyPrice } from "@/lib/site";
import { formatRoundedDownQuestionCount, servedQuestionCount, type BoardQuestionUnits } from "@/lib/counts";
import type { BoardLandingModel } from "@/lib/marketing/board-landing/model";

export type BoardSlug = "nclex" | "naplex" | "usmle" | "aanp-fnp" | "pance" | "npte-pt";

export type BoardPainPoint = {
  id: string;
  worry: string;
  fix: string;
  /** 3–5 words for icon-led landing visuals. */
  shortLabel: string;
};

export type BoardQuestionTypeIcon = {
  id: string;
  label: string;
  live: boolean;
};

export type BoardLandingVisuals = {
  proPrice: string;
  liveCount: string | null;
  steps: { id: string; label: string; detail: string }[];
  questionTypes: BoardQuestionTypeIcon[];
  showPracticeDevice: boolean;
};

export type BoardPracticeFlowStep = {
  id: string;
  label: string;
  detail: string;
};

const STEPS: readonly BoardPracticeFlowStep[] = [
  { id: "practice", label: "Practice", detail: "Timed sets and full exams from the live bank." },
  { id: "review", label: "Review", detail: "Keyed answers, distractor reasons, and sources." },
  {
    id: "prepare",
    label: "Prepare",
    detail: "Spot weak blueprint areas and build stamina before exam day.",
  },
];

export function boardPracticeFlowSteps(_slug?: BoardSlug): readonly BoardPracticeFlowStep[] {
  return STEPS;
}

export function boardThemeClass(slug: BoardSlug): string {
  return `board-landing--${slug.replace(/[^a-z0-9]/g, "-")}`;
}

export function heroWhyUs(slug: BoardSlug): string {
  switch (slug) {
    case "nclex":
      return "Next Generation cases. A rationale for every choice.";
    case "naplex":
      return "Calculations, drug vignettes, and the work behind each answer.";
    case "usmle":
      return "Step 1, Step 2 CK, and Step 3. A rationale for every choice.";
    case "aanp-fnp":
      return "Lifespan vignettes, with a rationale for every choice.";
    case "pance":
      return "Organ-system vignettes, with a rationale for every choice.";
    case "npte-pt":
      return "Clinical scenarios, with a rationale for every choice.";
    default:
      return "Live board questions with teachable rationales on one Pro plan.";
  }
}

export function boardPainPoints(slug: BoardSlug): BoardPainPoint[] {
  switch (slug) {
    case "nclex":
      return [
        {
          id: "ngn",
          shortLabel: "Next Gen feels new",
          worry: "Next Gen item types feel unfamiliar",
          fix: "Case studies, bow-tie items, and trend items are in the bank. Practice them before test day.",
        },
        {
          id: "cat",
          shortLabel: "The exam can stop early",
          worry: "Unsure when the CAT will shut off",
          fix: "A computer-adaptive exam can end before you expect. Timed practice makes that feel ordinary.",
        },
        {
          id: "cost",
          shortLabel: "Prep adds up",
          worry: "30-day prep subscriptions add up",
          fix: `${TRIAL_DAYS} days free, no card. Then ${formatMonthlyPrice("pro")}/month. Cancel anytime.`,
        },
      ];
    case "naplex":
      return [
        {
          id: "calc",
          shortLabel: "Math under the clock",
          worry: "Calculations under time pressure",
          fix: "Calculation items include the setup, the conversion, and the final volume.",
        },
        {
          id: "volume",
          shortLabel: "Too many drugs",
          worry: "The drug list is huge",
          fix: "Top 500 drug cards sit next to pharmacotherapy questions on the NABP areas.",
        },
        {
          id: "retake",
          shortLabel: "A second attempt",
          worry: "What if this is my second attempt",
          fix: "The bank is the same either way. Work the items you miss, then sit again when you are ready.",
        },
      ];
    case "usmle":
      return [
        {
          id: "volume",
          shortLabel: "Mechanisms that fade",
          worry: "Mechanisms that will not stick",
          fix: "Short Step 1 sets you can repeat. The rationale stays with the item.",
        },
        {
          id: "clerkship",
          shortLabel: "Studying on clerkships",
          worry: "No long block between patients",
          fix: "Step 2 CK sets are built as short sessions for rotations.",
        },
        {
          id: "shifts",
          shortLabel: "Studying around shifts",
          worry: "Step 3 around call",
          fix: "Step 3 questions are clinical management for residency. One plan covers all three Steps.",
        },
      ];
    case "aanp-fnp":
      return [
        {
          id: "shift",
          shortLabel: "After a 12-hour shift",
          worry: "Studying after a long shift",
          fix: "A short set between shifts. No long block required.",
        },
        {
          id: "scope",
          shortLabel: "Pediatrics to geriatrics",
          worry: "Primary care across the lifespan",
          fix: "The AANP FNP bank covers pediatrics, adults, and older adults. This is the AANP exam, not ANCC.",
        },
        {
          id: "next",
          shortLabel: "The best next step",
          worry: "Several answers look plausible",
          fix: "Each choice has a rationale, including why the near-misses are not the next step.",
        },
      ];
    case "pance":
      return [
        {
          id: "breadth",
          shortLabel: "Every organ system",
          worry: "Every organ system is in play",
          fix: "Practice follows the current NCCPA organ-system weights. Allocations may vary slightly.",
        },
        {
          id: "pace",
          shortLabel: "Five-hour stamina",
          worry: "Five hours is a long sit",
          fix: "A full practice exam is 300 questions in 5 blocks of 60, with a break between blocks.",
        },
        {
          id: "didactic",
          shortLabel: "Didactic and EORs",
          worry: "Studying during didactic and EORs",
          fix: "The same bank works for rotation questions and for the five-hour exam.",
        },
      ];
    case "npte-pt":
      return [
        {
          id: "msk",
          shortLabel: "Dense musculoskeletal",
          worry: "Musculoskeletal content is dense",
          fix: "MSK items sit next to Anatomy Explorer, special tests, and gait.",
        },
        {
          id: "systems",
          shortLabel: "The other systems",
          worry: "Cardio, neuro, and skin go quiet",
          fix: "Mixed sets keep cardiopulmonary, neuromuscular, and integumentary in the rotation.",
        },
        {
          id: "clinicals",
          shortLabel: "Through clinicals",
          worry: "Studying through clinicals",
          fix: "Short sets that fit around a clinical day. This does not replace FSBPT retired forms.",
        },
      ];
    default:
      return [];
  }
}

function nclexQuestionTypes(_bankTypes: Record<string, number>): BoardQuestionTypeIcon[] {
  return [
    { id: "case", label: "Case study", live: true },
    { id: "bowtie", label: "Bow-tie", live: true },
    { id: "trend", label: "Trend", live: true },
  ].filter((row) => row.live);
}

function pharmacyQuestionTypes(bankTypes: Record<string, number>): BoardQuestionTypeIcon[] {
  const count = (types: string[]) =>
    types.reduce((sum, type) => sum + (bankTypes[type.toLowerCase()] ?? 0), 0);
  return [
    { id: "vignette", label: "Vignettes", live: count(["vignette"]) > 0 },
    { id: "calc", label: "Calculations", live: count(["constructed_response"]) > 0 },
    { id: "sata", label: "SATA", live: count(["select_all", "sata"]) > 0 },
    { id: "exhibit", label: "Exhibits", live: count(["exhibit"]) > 0 },
  ].filter((row) => row.live);
}

function genericQuestionTypes(): BoardQuestionTypeIcon[] {
  return [
    { id: "mcq", label: "MCQ vignettes", live: true },
    { id: "timed", label: "Timed blocks", live: true },
    { id: "full", label: "Full exams", live: true },
  ];
}

export function buildBoardVisuals(input: {
  slug: BoardSlug;
  examKey: ExamSeoKey;
  units: BoardQuestionUnits | null;
  offer: NonNullable<BoardLandingModel["heroOffer"]>;
  bankTypes?: Record<string, number>;
}): BoardLandingVisuals {
  let questionTypes: BoardQuestionTypeIcon[] = [];
  if (input.slug === "nclex") {
    questionTypes = nclexQuestionTypes(input.bankTypes ?? {});
  } else if (input.slug === "naplex") {
    questionTypes = pharmacyQuestionTypes(input.bankTypes ?? {});
  } else {
    questionTypes = genericQuestionTypes();
  }
  return {
    proPrice: input.offer.proPrice,
    liveCount: input.units ? formatRoundedDownQuestionCount(servedQuestionCount(input.units)) : input.offer.liveQuestions,
    steps: [...STEPS],
    questionTypes,
    showPracticeDevice: input.slug === "nclex" || input.slug === "naplex",
  };
}

export function formatHeroCtaMicrocopy(liveCount: string | null): string {
  const countPart = liveCount ? `${liveCount} live questions` : "Live question bank";
  return `${countPart} · ${TRIAL_DAYS}-day trial · no payment method required`;
}

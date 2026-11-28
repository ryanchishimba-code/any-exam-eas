import type { LandingExamCountDisplay } from "@/lib/marketing/question-bank-counts";

/** Value-stack order on /pricing. Labels match the page, counts come from the live bank. */
export const PRICING_BOARD_ROWS = [
  { slug: "nclex", label: "NCLEX", chip: "chip-nclex" },
  { slug: "usmle", label: "USMLE Steps 1–3", chip: "chip-usmle" },
  { slug: "naplex", label: "NAPLEX", chip: "chip-naplex" },
  { slug: "pance", label: "PANCE", chip: "chip-pance" },
  { slug: "aanp-fnp", label: "AANP FNP", chip: "chip-aanp" },
  { slug: "npte-pt", label: "NPTE-PT", chip: "chip-npte" },
] as const;

export type PricingBoardRow = {
  slug: (typeof PRICING_BOARD_ROWS)[number]["slug"];
  label: string;
  chip: string;
  /** Exact live count, already grouped. Empty when that board's lookup failed. */
  countLabel: string;
};

export function pricingBoardRows(
  exams: Pick<LandingExamCountDisplay, "slug" | "countLabel">[]
): PricingBoardRow[] {
  return PRICING_BOARD_ROWS.map((board) => ({
    slug: board.slug,
    label: board.label,
    chip: board.chip,
    countLabel: exams.find((exam) => exam.slug === board.slug)?.countLabel?.trim() ?? "",
  }));
}

/**
 * Daily figure for the value stack. A month is 30 days.
 * $27.99 / 30 = $0.93. Empty when there is no monthly price.
 */
export function formatMonthlyDailyUsd(monthlyUsd: number): string {
  if (!Number.isFinite(monthlyUsd) || monthlyUsd <= 0) return "";
  const cents = Math.round((monthlyUsd / 30) * 100);
  return `$${(cents / 100).toFixed(2)}`;
}

/** Live total for "About N questions". Empty when the bank read failed. */
export function pricingAboutLabel(exactLabel: string | null | undefined): string {
  const label = exactLabel?.trim() ?? "";
  if (!label || label === "—") return "";
  return label;
}

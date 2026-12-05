/** BLS OEWS median annual wages, May 2025. Registered nurses vs all occupations. */
export const NCLEX_RN_MEDIAN_WAGE_USD = 97_550;
export const NCLEX_ALL_JOBS_MEDIAN_WAGE_USD = 50_980;

export const NCLEX_WAGE_EYEBROW = "Your future as an RN starts here.";

export const NCLEX_WAGE_SOURCE_LINE =
  "Median annual wage, May 2025. Source: U.S. Bureau of Labor Statistics";

export const NCLEX_WAGE_SOURCE_URL = "https://www.bls.gov/ooh/healthcare/registered-nurses.htm";

/** Shorter bar as a percent of the registered-nurse bar. Never above 100. */
export function nclexAllJobsBarPercent(
  rnWage = NCLEX_RN_MEDIAN_WAGE_USD,
  allJobsWage = NCLEX_ALL_JOBS_MEDIAN_WAGE_USD
): number {
  if (!Number.isFinite(rnWage) || rnWage <= 0) return 0;
  const ratio = Math.max(0, allJobsWage) / rnWage;
  return Math.round(Math.min(1, ratio) * 1000) / 10;
}

export function formatAnnualWage(amount: number): string {
  return `$${Math.round(amount).toLocaleString("en-US")}/year`;
}

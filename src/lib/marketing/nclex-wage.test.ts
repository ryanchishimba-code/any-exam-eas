import { describe, expect, it } from "vitest";
import {
  NCLEX_ALL_JOBS_MEDIAN_WAGE_USD,
  NCLEX_RN_MEDIAN_WAGE_USD,
  NCLEX_WAGE_EYEBROW,
  NCLEX_WAGE_SOURCE_URL,
  formatAnnualWage,
  nclexAllJobsBarPercent,
} from "@/lib/marketing/nclex-wage";

describe("NCLEX wage chart", () => {
  it("keeps the BLS medians and a shorter second bar", () => {
    expect(NCLEX_RN_MEDIAN_WAGE_USD).toBe(97550);
    expect(NCLEX_ALL_JOBS_MEDIAN_WAGE_USD).toBe(50980);
    expect(formatAnnualWage(NCLEX_RN_MEDIAN_WAGE_USD)).toBe("$97,550/year");
    expect(formatAnnualWage(NCLEX_ALL_JOBS_MEDIAN_WAGE_USD)).toBe("$50,980/year");
    expect(nclexAllJobsBarPercent()).toBeLessThan(100);
    expect(nclexAllJobsBarPercent()).toBeGreaterThan(50);
    expect(NCLEX_WAGE_EYEBROW).toBe("Your future as an RN starts here.");
    expect(NCLEX_WAGE_SOURCE_URL).toBe("https://www.bls.gov/ooh/healthcare/registered-nurses.htm");
  });
});

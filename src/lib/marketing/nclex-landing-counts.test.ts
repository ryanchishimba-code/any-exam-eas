import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { boardQuestionUnits } from "@/lib/counts";
import {
  applyNclexLandingCounts,
  NCLEX_LANDING_COUNT_REVALIDATE_SECONDS,
  nclexUnitsFromLandingCounts,
} from "@/lib/marketing/nclex-landing-counts";

describe("NCLEX landing counts", () => {
  it("reads the nursing serve gate and refreshes with the page", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/lib/marketing/nclex-landing-counts.ts"),
      "utf8"
    );
    expect(source).toContain('countActiveQuestions("nursing")');
    expect(source).not.toContain("ActiveInventoryCount");
    const practice = readFileSync(
      path.join(process.cwd(), "src/lib/question-bank-db.ts"),
      "utf8"
    );
    const countFn = practice.slice(practice.indexOf("export async function countActiveQuestions"));
    expect(countFn.slice(0, 900)).toContain('FROM "ActiveInventoryCount"');
    expect(countFn.slice(0, 900)).not.toContain("studentEligibleAndSql()");
    expect(countFn.slice(0, 900)).not.toContain('"QuestionBankItem"');
    expect(source).toContain("loadClinicalExtrasOverHttp");
    expect(NCLEX_LANDING_COUNT_REVALIDATE_SECONDS).toBe(300);
    const page = readFileSync(path.join(process.cwd(), "src/app/nclex/page.tsx"), "utf8");
    expect(page).toContain("export const revalidate = 300");
    expect(page).toContain("loadNclexLandingCounts");
  });

  it("replaces the question total and the published catalog", () => {
    const units = boardQuestionUnits({
      slug: "nclex",
      bankItems: 4192,
      formats: { mcq: 4100, ngn: 70, case: 22 },
      clinical: { standaloneNgn: 66, caseStudies: 99, caseItems: 594 },
    });
    const next = applyNclexLandingCounts(units, {
      servedQuestions: 4188,
      clinical: { standaloneNgn: 66, caseStudies: 109, caseItems: 654 },
    });
    expect(next.bankItems).toBe(4188);
    expect(next.caseStudies).toBe(109);
    expect(next.caseItems).toBe(654);
    expect(next.standaloneNgn).toBe(66);
    expect(next.standaloneMcq + next.bankNgnStyle + next.bankCaseStyle).toBe(4188);
  });

  it("keeps published NGN when the catalog read did not finish", () => {
    const units = boardQuestionUnits({
      slug: "nclex",
      bankItems: 4192,
      formats: { mcq: 4192, ngn: 0, case: 0 },
      clinical: { standaloneNgn: 66, caseStudies: 99, caseItems: 594 },
    });
    const next = applyNclexLandingCounts(units, {
      servedQuestions: 4188,
      clinical: null,
    });
    expect(next.bankItems).toBe(4188);
    expect(next.caseStudies).toBe(99);
    expect(next.caseItems).toBe(594);
  });

  it("builds a page model when the stored snapshot is missing", () => {
    const units = nclexUnitsFromLandingCounts({
      servedQuestions: 4188,
      clinical: { standaloneNgn: 66, caseStudies: 109, caseItems: 654 },
    });
    expect(units.slug).toBe("nclex");
    expect(units.bankItems).toBe(4188);
    expect(units.caseStudies).toBe(109);
  });
});

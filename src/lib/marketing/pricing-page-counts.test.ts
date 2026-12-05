import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatExactQuestionCount } from "@/lib/counts";
import { liveBoardQuestionCountsFromRows } from "@/lib/marketing/live-board-counts";
import {
  pricingBoardServedCount,
  pricingPageCountView,
} from "@/lib/marketing/pricing-page-counts";
import type { LandingExamCountDisplay } from "@/lib/marketing/question-bank-counts";

function exam(slug: string, served: number): LandingExamCountDisplay {
  return {
    slug,
    label: slug,
    countLabel: served > 0 ? formatExactQuestionCount(served) : "",
    questionsLabel: served > 0 ? `${formatExactQuestionCount(served)} questions` : "",
    sentence: served > 0 ? `${formatExactQuestionCount(served)} questions` : "",
    roundedDown: "",
    served,
    color: "#000",
  };
}

const SNAPSHOT = [
  exam("usmle", 10_826),
  exam("nclex", 4_188),
  exam("naplex", 4_411),
  exam("pance", 2_856),
  exam("aanp-fnp", 4_937),
  exam("npte-pt", 1_748),
];

function liveCounts() {
  return liveBoardQuestionCountsFromRows([
    { fieldId: "nursing", itemType: "mcq", count: 4_000 },
    { fieldId: "usmle-step-1", itemType: "mcq", count: 3_145 },
    { fieldId: "usmle-step-2", itemType: "mcq", count: 3_214 },
    { fieldId: "usmle-step-3", itemType: "mcq", count: 4_467 },
    { fieldId: "pharmacy", itemType: "mcq", count: 4_411 },
    { fieldId: "pance", itemType: "mcq", count: 2_995 },
    { fieldId: "aanp-fnp", itemType: "mcq", count: 4_937 },
    { fieldId: "npte-pt", itemType: "mcq", count: 1_748 },
  ]);
}

describe("pricing page board counts", () => {
  it("uses the /nclex serve count and leaves published NGN out", () => {
    const view = pricingPageCountView({
      exams: SNAPSHOT,
      nclexServed: 3_810,
      live: liveCounts(),
    });
    const nclex = view.exams.find((row) => row.slug === "nclex");
    expect(nclex?.served).toBe(3_810);
    expect(nclex?.countLabel).toBe("3,810");
    expect(nclex?.questionsLabel).toBe("3,810 questions");
    expect(pricingBoardServedCount("nclex", 4_188, { nclexServed: 3_810, live: liveCounts() })).toBe(
      3_810
    );
  });

  it("replaces a stale board total with the board page's live count and keeps the rows in the headline", () => {
    const view = pricingPageCountView({
      exams: SNAPSHOT,
      nclexServed: 3_810,
      live: liveCounts(),
    });
    expect(view.exams.find((row) => row.slug === "pance")?.countLabel).toBe("2,995");
    expect(view.exams.find((row) => row.slug === "usmle")?.countLabel).toBe("10,826");
    expect(view.exams.find((row) => row.slug === "naplex")?.countLabel).toBe("4,411");
    expect(view.exams.find((row) => row.slug === "aanp-fnp")?.countLabel).toBe("4,937");
    expect(view.exams.find((row) => row.slug === "npte-pt")?.countLabel).toBe("1,748");
    const shown = view.exams.reduce((sum, row) => sum + row.served, 0);
    expect(shown).toBe(3_810 + 10_826 + 4_411 + 2_995 + 4_937 + 1_748);
    expect(view.exactLabel).toBe("28,727");
    expect(view.staticLabel).toBe("28,700+");
    expect(SNAPSHOT[1]?.served).toBe(4_188);
    expect(SNAPSHOT[1]?.countLabel).toBe("4,188");
  });

  it("keeps the marketing snapshot when the board-page reads did not finish", () => {
    const view = pricingPageCountView({
      exams: SNAPSHOT,
      nclexServed: null,
      live: null,
    });
    expect(view.exams.find((row) => row.slug === "nclex")?.countLabel).toBe("4,188");
    expect(view.exams.find((row) => row.slug === "pance")?.countLabel).toBe("2,856");
    expect(view.exactLabel).toBe(formatExactQuestionCount(4_188 + 10_826 + 4_411 + 2_856 + 4_937 + 1_748));
  });

  it("uses the live field total for NCLEX only when the /nclex read failed", () => {
    const served = pricingBoardServedCount("nclex", 4_188, {
      nclexServed: null,
      live: liveCounts(),
    });
    expect(served).toBe(4_000);
  });

  it("omits a board whose snapshot and live read are both empty", () => {
    const view = pricingPageCountView({
      exams: [exam("nclex", 0), exam("pance", 0)],
      nclexServed: null,
      live: null,
    });
    expect(view.exams.every((row) => row.countLabel === "")).toBe(true);
    expect(view.exactLabel).toBe("");
    expect(view.staticLabel).toBe("");
  });

  it("reads the board pages' count loaders and stays on the static pricing route", () => {
    const page = readFileSync(
      path.join(process.cwd(), "src/app/(marketing)/pricing/page.tsx"),
      "utf8"
    );
    expect(page).toContain("loadNclexLandingCounts");
    expect(page).toContain("loadLiveBoardQuestionCounts");
    expect(page).toContain("loadPublicQuestionCounts({ dynamic: false })");
    expect(page).toContain("pricingPageCountView");
    expect(page).toContain("export const revalidate = 300");
    expect(page).not.toContain('dynamic = "force-dynamic"');
    expect(page).not.toMatch(/4,188|4188/);
  });
});

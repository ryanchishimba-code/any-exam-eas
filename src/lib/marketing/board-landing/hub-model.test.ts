import { describe, expect, it } from "vitest";
import { boardQuestionUnits } from "@/lib/counts";
import { OPEN_FNP_QUICK_BITE_SLUG } from "@/lib/quick-bites/fnp-catalog";
import { OPEN_PANCE_QUICK_BITE_SLUG } from "@/lib/quick-bites/pance-catalog";
import { TRIAL_DAYS } from "@/lib/billing-config";
import { formatMonthlyPrice } from "@/lib/site";
import { boardPainPoints } from "./board-theme";
import { buildHubLandingModel } from "./hub-model";
import { SEO_TITLE_MAX } from "@/lib/seo/meta-budget";
import { buildHubLandingMetadata } from "./hub-model";

const BANNED = /uworld|archer|kaplan|rxprep|amboss/i;

describe("hub board landing model", () => {
  it("builds a lean USMLE page with hero offer and FAQ schema", () => {
    const model = buildHubLandingModel({
      examKey: "usmle",
      degraded: false,
      units: boardQuestionUnits({
        slug: "usmle",
        bankItems: 500,
        formats: { mcq: 500, ngn: 0, case: 0 },
        clinical: { standaloneNgn: 0, caseStudies: 0, caseItems: 0 },
      }),
      usmleStepCounts: { step1: 100, step2: 200, step3: 50 },
    });
    const serialized = JSON.stringify(model);
    expect(serialized).not.toMatch(BANNED);
    expect(model.heroOffer?.proPrice).toMatch(/\$27\.99\/mo/);
    expect(model.h1Lead).toBe("USMLE practice questions with rationales");
    expect(model.h1Accent).toBe("");
    expect(model.heroTestimonial).toBeNull();
    expect(model.heroChips).toHaveLength(3);
    expect(model.features.some((card) => card.id === "anatomy-explorer")).toBe(true);
    expect(model.sample).toBeNull();
    expect(model.stats.map((stat) => stat.label)).toEqual(["Questions", "Step 1", "Step 2 CK", "Step 3"]);
    expect(model.faqs.length).toBeGreaterThanOrEqual(4);
    expect(serialized).toMatch(/FAQPage/);
  });

  it("attaches one Quick Bites sample on PANCE and AANP FNP hub pages", () => {
    const pance = buildHubLandingModel({
      examKey: "pance",
      degraded: false,
      units: boardQuestionUnits({
        slug: "pance",
        bankItems: 200,
        formats: { mcq: 200, ngn: 0, case: 0 },
      }),
    });
    expect(pance.quickBite?.slug).toBe(OPEN_PANCE_QUICK_BITE_SLUG);
    expect(pance.features.some((card) => card.id === "quick-bites-lectures")).toBe(true);

    const fnp = buildHubLandingModel({
      examKey: "aanp-fnp",
      degraded: false,
      units: boardQuestionUnits({
        slug: "aanp-fnp",
        bankItems: 200,
        formats: { mcq: 200, ngn: 0, case: 0 },
      }),
    });
    expect(fnp.quickBite?.slug).toBe(OPEN_FNP_QUICK_BITE_SLUG);
    for (const model of [pance, fnp]) {
      const videos = (model.jsonLd["@graph"] as { "@type": string; uploadDate?: string }[]).filter(
        (node) => node["@type"] === "VideoObject"
      );
      for (const video of videos) {
        expect(video.uploadDate).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
      }
    }
  });

  it("keeps the monthly price out of board body copy", () => {
    for (const slug of ["naplex", "usmle", "aanp-fnp", "pance", "npte-pt"] as const) {
      const points = boardPainPoints(slug);
      expect(points).toHaveLength(3);
      expect(points.some((point) => point.id === "cost")).toBe(false);
      expect(points.map((point) => point.fix).join(" ")).not.toMatch(/\$|another subscription/i);
    }
    const nclex = boardPainPoints("nclex").find((point) => point.id === "cost");
    expect(nclex?.fix).toBe(
      `${TRIAL_DAYS} days free, no card. Then ${formatMonthlyPrice("pro")}/month. Cancel anytime.`
    );
  });

  it("keeps hub metadata inside SEO budget", () => {
    const meta = buildHubLandingMetadata("pance");
    const title = typeof meta.title === "object" ? meta.title?.absolute : meta.title;
    expect(String(title).length).toBeLessThanOrEqual(SEO_TITLE_MAX);
  });
});

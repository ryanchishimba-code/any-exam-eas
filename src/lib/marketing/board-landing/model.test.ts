import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { boardQuestionUnits } from "@/lib/counts";
import { OPEN_QUICK_BITE_SLUG } from "@/lib/quick-bites/catalog";
import { OPEN_FNP_QUICK_BITE_SLUG } from "@/lib/quick-bites/fnp-catalog";
import { OPEN_PANCE_QUICK_BITE_SLUG } from "@/lib/quick-bites/pance-catalog";
import { OPEN_PHARMACY_QUICK_BITE_SLUG } from "@/lib/quick-bites/pharmacy-catalog";
import { SEO_DESC_MAX, SEO_DESC_MIN, SEO_TITLE_MAX } from "@/lib/seo/meta-budget";
import { sumBankTypeCounts } from "./bank-types";
import {
  buildNclexLandingModel,
  iso8601Duration,
  mediaVersionUploadDate,
  nclexFormatCards,
  nclexHeroChips,
  nclexMetaDescription,
  nclexMetaTitle,
  openBoardQuickBite,
} from "./model";

const BANNED = /uworld|archer|kaplan|rxprep|amboss/i;

describe("NCLEX landing model", () => {
  it("keeps the title and description inside the SEO budget", () => {
    const title = nclexMetaTitle();
    const description = nclexMetaDescription();
    expect(title.length).toBeLessThanOrEqual(SEO_TITLE_MAX);
    expect(title.length).toBeGreaterThanOrEqual(50);
    expect(description.length).toBeGreaterThanOrEqual(SEO_DESC_MIN);
    expect(description.length).toBeLessThanOrEqual(SEO_DESC_MAX);
    expect(description).toMatch(/NCLEX-RN practice questions/i);
    expect(description).toMatch(/Next Gen NCLEX/i);
    expect(description).not.toMatch(/\$|one plan/i);
  });

  it("uses live counts and hides item types at zero", () => {
    const cards = nclexFormatCards({
      bankTypes: { select_all: 12, ngn_matrix: 0, ngn_bowtie: 3 },
      caseStudies: 4,
      caseItems: 24,
      standaloneNgn: 0,
      bankNgnStyle: 15,
      bankCaseStyle: 0,
    });
    expect(cards.map((card) => card.id)).toEqual(["case", "sata", "bowtie"]);
    expect(cards.find((card) => card.id === "matrix")).toBeUndefined();
    expect(JSON.stringify(cards)).toContain("12");
    expect(JSON.stringify(cards)).toContain("3");
    expect(JSON.stringify(cards)).not.toMatch(/matrix/i);
  });

  it("names a leftover NGN bucket without inventing a type", () => {
    const cards = nclexFormatCards({
      bankTypes: {},
      caseStudies: 0,
      caseItems: 0,
      standaloneNgn: 2,
      bankNgnStyle: 9,
      bankCaseStyle: 0,
    });
    expect(cards.map((card) => card.title)).toEqual(["NGN-style items", "Standalone NGN items"]);
    expect(JSON.stringify(cards)).not.toMatch(/bow-tie|matrix/i);
  });

  it("builds the page from real prices, seeded quotes, and one nursing video", () => {
    const model = buildNclexLandingModel({
      degraded: false,
      units: boardQuestionUnits({
        slug: "nclex",
        bankItems: 100,
        formats: { mcq: 80, ngn: 20, case: 0 },
        clinical: { standaloneNgn: 2, caseStudies: 1, caseItems: 6 },
      }),
      bankTypes: { select_all: 20 },
      sample: null,
      testimonials: [],
    });
    const serialized = JSON.stringify(model);
    expect(serialized).not.toMatch(BANNED);
    expect(serialized).not.toMatch(/aggregateRating|reviewCount|ratingValue/);
    expect(serialized).not.toMatch(/\b\d+ lessons\b/);
    expect(model.prices.map((price) => price.amount)).toEqual(["$27.99/mo"]);
    expect(model.prices[0]?.label).toBe("AnyExamEasy Pro");
    expect(model.proofPoints).toEqual([]);
    expect(model.heroChips).toHaveLength(3);
    expect(model.heroChips?.[0]?.text).toBe("5-day free trial, no card required");
    expect(model.heroChips?.[1]?.text).toMatch(/Detailed rationales/i);
    expect(nclexHeroChips(model.heroOffer!)[2]?.text).toMatch(/NGN case studies/i);
    expect(model.features.map((feature) => feature.id)).toEqual(
      expect.arrayContaining(["adaptive", "readiness", "explained", "qotd", "review", "mobile"])
    );
    expect(model.features.find((feature) => feature.id === "ngn")?.line).toMatch(/select all that apply/i);
    expect(model.heroOffer.liveQuestions).toBe("100");
    expect(model.heroOffer.proPrice).toBe("$27.99/mo");
    expect(serialized).not.toMatch(/\$139|\$349|Save \$|typical 30-day prep/i);
    expect(model.stats.map((stat) => stat.label)).toEqual([
      "Questions",
      "Case studies",
      "Published NGN items",
      "NCSBN test plan",
    ]);
    expect(model.stats[2]?.value).toBe("8");
    expect(model.stats[0]?.value).toBe("100");
    expect(model.stories.length).toBeGreaterThan(0);
    expect(model.stories.some((story) => story.name === "Nathan C.")).toBe(true);
    expect(model.h1Lead).toBe(
      "NCLEX-RN practice questions with rationales"
    );
    expect(model.h1Accent).toBe("");
    expect(model.heroTestimonial?.name).toBe("Nathan C.");
    expect(model.nclexCompare?.bars.length).toBeGreaterThan(2);
    expect(model.studentTrustBadge?.label).toMatch(/Trusted by nurses and nursing students/);
    expect(model.formats).toEqual([]);
    expect(model.faqs).toHaveLength(5);
    expect(model.faqs.find((faq) => faq.question === "How much does NCLEX prep cost?")?.answer).toBe(
      "Pro is $27.99/month after your 5-day free trial. Cancel anytime."
    );
    expect(JSON.stringify(model.jsonLd)).toMatch(/dateModified/);
    expect(model.quickBite?.slug).toBe(OPEN_QUICK_BITE_SLUG);
    expect(model.quickBite?.mediaUrl).toBe(`/api/quick-bites/${OPEN_QUICK_BITE_SLUG}/media`);
    expect(model.faqs.map((faq) => faq.question).join(" ")).toMatch(/how many|Next Gen|cost|trial|rationales|reviews/i);
    const types = (model.jsonLd["@graph"] as { "@type": string }[]).map((node) => node["@type"]);
    expect(types).toEqual(
      expect.arrayContaining(["BreadcrumbList", "Course", "FAQPage", "VideoObject"])
    );
    const video = (model.jsonLd["@graph"] as { "@type": string; name?: string; uploadDate?: string }[]).find(
      (node) => node["@type"] === "VideoObject"
    );
    expect(video?.name).toBe("How the Nursing Boards Work");
    expect(video?.uploadDate).toBe("2026-10-17T00:00:00-05:00");
    expect(model.sample?.stem.length).toBeGreaterThan(40);
    expect(model.sample?.options.some((option) => option.correct && option.rationale)).toBe(true);
  });

  it("omits numeric stats when the bank lookup failed", () => {
    const model = buildNclexLandingModel({
      degraded: true,
      units: boardQuestionUnits({
        slug: "nclex",
        bankItems: 100,
        formats: { mcq: 100, ngn: 0, case: 0 },
      }),
      bankTypes: {},
      sample: null,
      testimonials: [],
    });
    expect(model.stats).toEqual([]);
    expect(model.countLine).toBeNull();
    expect(model.faqs[0]?.answer).toMatch(/do not guess a number/i);
  });
});

describe("Quick Bites sample", () => {
  it("exposes one nursing sample and one pharmacy sample, with no lesson count", () => {
    const nursing = openBoardQuickBite("nursing");
    const pharmacy = openBoardQuickBite("pharmacy");
    const fnp = openBoardQuickBite("fnp");
    const pance = openBoardQuickBite("pance");
    expect(nursing?.slug).toBe(OPEN_QUICK_BITE_SLUG);
    expect(pharmacy?.slug).toBe(OPEN_PHARMACY_QUICK_BITE_SLUG);
    expect(fnp?.slug).toBe(OPEN_FNP_QUICK_BITE_SLUG);
    expect(pance?.slug).toBe(OPEN_PANCE_QUICK_BITE_SLUG);
    expect(fnp?.mediaUrl).toBe(`/api/quick-bites-fnp/${OPEN_FNP_QUICK_BITE_SLUG}/media`);
    expect(pance?.mediaUrl).toBe(`/api/quick-bites-pance/${OPEN_PANCE_QUICK_BITE_SLUG}/media`);
    expect(nursing?.isoDuration).toBe("PT3M15S");
    expect(mediaVersionUploadDate("v2-20261017")).toBe("2026-10-17T00:00:00-05:00");
    expect(mediaVersionUploadDate("v1-20260115")).toBe("2026-01-15T00:00:00-06:00");
    expect(mediaVersionUploadDate("v2-20260231")).toBeNull();
    expect(mediaVersionUploadDate("v2")).toBeNull();
    expect(iso8601Duration("3:15")).toBe("PT3M15S");
    expect(JSON.stringify(nursing)).not.toMatch(/lessons|locked|premium/i);
  });

  it("does not list episodes or counts in the landing section", () => {
    const landing = readFileSync(
      path.resolve(process.cwd(), "src/components/marketing/board-landing/BoardLanding.tsx"),
      "utf8"
    );
    expect(landing).not.toMatch(/QUICK_BITE_EPISODES|lessons|locked/i);
    expect(landing).toMatch(/HomeSamplePlayer/);
    expect(landing).toMatch(/BoardStatStrip/);
    expect(landing).toMatch(/MarketingHeroActions/);
    expect(landing).toMatch(/BoardFeatureGrid/);
  });
});

describe("bank type sums", () => {
  it("drops empty and blank types", () => {
    expect(
      sumBankTypeCounts([
        { itemType: "select_all", count: 4 },
        { itemType: "matrix", count: 0 },
        { itemType: "  ", count: 3 },
        { itemType: "NGN_Bowtie", count: "2" },
      ])
    ).toEqual({ select_all: 4, ngn_bowtie: 2 });
  });
});

describe("NCLEX crawl files", () => {
  it("keeps /nclex in the sitemap and allows it in robots", async () => {
    const { buildSitemapGroups } = await import("@/lib/seo/sitemap-catalog");
    const { robotsAllowsPath } = await import("@/lib/seo/crawl-policy");
    const robots = readFileSync(path.resolve(process.cwd(), "src/app/robots.ts"), "utf8");
    expect(
      buildSitemapGroups({ posts: [] }).pages.some((url) => url.loc.endsWith("/nclex"))
    ).toBe(true);
    expect(robotsAllowsPath("/nclex")).toBe(true);
    expect(robots).toContain("https://www.anyexameasy.com/sitemap.xml");
  });
});

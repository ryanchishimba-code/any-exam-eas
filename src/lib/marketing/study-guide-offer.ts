import { landingTrialHrefForExam } from "@/lib/landing/content";
import {
  STUDY_GUIDES,
  studyGuideRouteBases,
  type StudyGuideExam,
} from "@/lib/nclex-study-guide/guide-registry";
import { GUIDE_SEO } from "@/lib/study-guides/seo-copy";
import { publicGuidePathForExam } from "@/lib/study-guides/public-catalog";
import { formatPricingCheckoutTrialOffer } from "@/lib/site";

/** Honest offer for the premium reference books. No discount percentages. */
export function studyGuideTrialLine(): string {
  return formatPricingCheckoutTrialOffer();
}

export type StudyGuideOfferCard = {
  exam: StudyGuideExam;
  title: string;
  body: string;
  trialHref: string;
  signInHref: string;
  /** Public study guide. This is the page search engines should crawl. */
  readHref: string;
  readLabel: string;
};

function offerBody(): string {
  return "Included with your trial. Bookmarks and highlights save on the trial or Pro plan.";
}

export function studyGuideOfferCards(): StudyGuideOfferCard[] {
  return (Object.keys(STUDY_GUIDES) as StudyGuideExam[]).map((exam) => {
    const config = STUDY_GUIDES[exam];
    const readHref = publicGuidePathForExam(exam) ?? config.routeBase;
    return {
      exam,
      title: config.title,
      body: offerBody(),
      trialHref: landingTrialHrefForExam(exam),
      signInHref: `/login?callbackUrl=${encodeURIComponent(config.routeBase)}&board=${exam}`,
      readHref,
      readLabel: GUIDE_SEO[exam].query,
    };
  });
}

export function isStudyGuideCallback(callbackUrl: string): boolean {
  const path = callbackUrl.split("?")[0] ?? callbackUrl;
  return studyGuideRouteBases().some(
    (base) => path === base || path.startsWith(`${base}/`)
  );
}

import { GUIDE_SEO } from "@/lib/study-guides/seo-copy";
import {
  PUBLIC_STUDY_GUIDE_LIST,
  publicStudyGuide,
  type PublicStudyGuideId,
} from "@/lib/study-guides/public-catalog";

const PRACTICE_LABEL: Record<PublicStudyGuideId, string> = {
  nclex: "NCLEX practice questions",
  naplex: "NAPLEX practice questions",
  usmle: "USMLE practice questions",
  pance: "PANCE practice questions",
  "aanp-fnp": "AANP FNP practice questions",
  "npte-pt": "NPTE practice questions",
};

const DAILY_LABEL: Record<PublicStudyGuideId, string> = {
  nclex: "NCLEX question of the day",
  naplex: "NAPLEX question of the day",
  usmle: "USMLE question of the day",
  pance: "PANCE question of the day",
  "aanp-fnp": "AANP FNP question of the day",
  "npte-pt": "NPTE question of the day",
};

export type PublicBoardLink = {
  id: PublicStudyGuideId;
  practiceLabel: string;
  practiceHref: string;
  guideLabel: string;
  guideHref: string;
  dailyLabel: string;
  dailyHref: string;
};

export function publicBoardLink(id: PublicStudyGuideId): PublicBoardLink {
  const guide = publicStudyGuide(id);
  return {
    id,
    practiceLabel: PRACTICE_LABEL[id],
    practiceHref: guide.boardHref,
    guideLabel: GUIDE_SEO[id].query,
    guideHref: guide.path,
    dailyLabel: DAILY_LABEL[id],
    dailyHref: guide.dailyHref,
  };
}

export function publicBoardLinks(): PublicBoardLink[] {
  return PUBLIC_STUDY_GUIDE_LIST.map((guide) => publicBoardLink(guide.id));
}

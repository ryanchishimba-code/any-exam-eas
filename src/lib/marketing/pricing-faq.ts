import { QUESTION_COUNT_AND_REPORT_NOTE } from "@/lib/legal";
import { PAID_REFUND_PARAGRAPH } from "@/lib/marketing/legal-copy";
import {
  SITE_NAME,
  TRIAL_DAYS,
  formatMonthlyPrice,
  formatTrialLabel,
  formatTrialQuestionLimit,
} from "@/lib/site";

export type PricingFaqItem = {
  question: string;
  answer: string;
};

/** Visible FAQ and FAQPage schema share this list so the answers cannot drift. */
export function pricingFaqItems(): PricingFaqItem[] {
  const monthly = formatMonthlyPrice("pro");
  return [
    {
      question: "What is included in the free trial?",
      answer: `${formatTrialLabel()} with ${formatTrialQuestionLimit()} across all six board exams — no payment method required.`,
    },
    {
      question: "What happens after the trial?",
      answer: `${TRIAL_DAYS} days free, then ${monthly}/month. Cancel anytime in Settings.`,
    },
    {
      question: "Can I cancel?",
      answer: "Cancel anytime in Settings.",
    },
    {
      question: "What is the refund policy?",
      answer: PAID_REFUND_PARAGRAPH,
    },
    {
      question: "What is included in Pro?",
      answer: `${SITE_NAME} Pro includes NCLEX, USMLE (Steps 1–3), NAPLEX, PANCE, AANP FNP, and NPTE-PT on one subscription at ${monthly}/mo, plus the question bank with a rationale for every option, Roadmap, Deep Dives, full-length practice exams, Quick Bites video lectures, drug cards, study guides, Anatomy Explorer, lab values and clinical calculators, and daily practice including Daily Vitals, Question of the Day, and the daily crossword.`,
    },
    {
      question: "Why does the question count say “about”?",
      answer: QUESTION_COUNT_AND_REPORT_NOTE,
    },
  ];
}

import { TRIAL_LIFETIME_QUESTIONS } from "@/lib/billing-config";
import { QUESTION_COUNT_AND_REPORT_NOTE } from "@/lib/legal";
import { TRIAL_DAYS, formatMonthlyPrice } from "@/lib/site";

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
      answer: `A ${TRIAL_DAYS}-day free trial includes ${TRIAL_LIFETIME_QUESTIONS} practice questions across all six boards. No card required.`,
    },
    {
      question: "What happens after the trial?",
      answer: `The trial is ${TRIAL_DAYS} days, then ${monthly}/month. Cancel in Settings before it ends and you are not charged.`,
    },
    {
      question: "Can I cancel?",
      answer:
        "Yes. Cancel anytime in Settings before the next renewal. That stops the next charge.",
    },
    {
      question: "What is the refund policy?",
      answer:
        "Paid charges are non-refundable except where the law requires a refund. Reporting a flawed question sends it for review. That review is not a refund.",
    },
    {
      question: "What is included for each board?",
      answer: `Each board includes practice questions, a Roadmap, Deep Dives, and full-length practice exams. One plan covers all six boards at ${monthly}/month.`,
    },
    {
      question: "Why does the question count say “about”?",
      answer: QUESTION_COUNT_AND_REPORT_NOTE,
    },
  ];
}

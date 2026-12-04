import { TRIAL_LIFETIME_QUESTIONS } from "@/lib/billing-config";
import { formatPlanUsd } from "@/lib/billing-plans";
import { trialUpgradeCheckoutHref } from "@/lib/dashboard/upgrade-banner";
import { MIXED_SUBJECT_ID, practiceTopicHref } from "@/lib/edtech/practice-links-core";
import { PRO_MONTHLY_PRICE_USD } from "@/lib/pricing-defaults";
import { trialDaysRemaining } from "@/lib/trial/trial-status";
import type { ExamSlug } from "@/types/edtech";

export const TRIAL_NEXT_PRIMARY_LABEL = "Keep going: next 10 questions";

export type TrialNextStepModel = {
  examSlug: ExamSlug;
  questionsUsed: number;
  questionLimit: number;
  daysLeft: number;
  usageLine: string;
  upgradeHref: string;
  upgradeLabel: string;
  cancelLine: string;
  practiceHref: string;
};

export function trialNextPracticeHref(examSlug: ExamSlug, fieldId: string): string {
  const base = practiceTopicHref(examSlug, MIXED_SUBJECT_ID, 10, undefined, { fieldId });
  const url = new URL(base, "https://anyexameasy.local");
  url.searchParams.set("autostart", "1");
  return `${url.pathname}?${url.searchParams.toString()}`;
}

export function trialNextUsageLine(questionsUsed: number, questionLimit: number, daysLeft: number): string {
  const used = Math.max(0, Math.round(questionsUsed) || 0);
  const limit = Math.max(0, Math.round(questionLimit) || 0);
  const days = Math.max(0, Math.round(daysLeft) || 0);
  const dayLabel = days === 1 ? "1 day left" : `${days} days left`;
  return `${used} of ${limit} questions used · ${dayLabel}`;
}

export function buildTrialNextStepModel(input: {
  examSlug: ExamSlug;
  fieldId: string;
  questionsUsed: number;
  trialEndsAt: Date;
  now?: Date;
  returnPath?: string;
}): TrialNextStepModel {
  const daysLeft = trialDaysRemaining(input.trialEndsAt, input.now);
  const monthly = formatPlanUsd(PRO_MONTHLY_PRICE_USD);
  return {
    examSlug: input.examSlug,
    questionsUsed: Math.max(0, Math.round(input.questionsUsed) || 0),
    questionLimit: TRIAL_LIFETIME_QUESTIONS,
    daysLeft,
    usageLine: trialNextUsageLine(input.questionsUsed, TRIAL_LIFETIME_QUESTIONS, daysLeft),
    upgradeHref: trialUpgradeCheckoutHref(input.returnPath ?? "/dashboard"),
    upgradeLabel: `Upgrade for ${monthly}/month`,
    cancelLine: "Cancel anytime.",
    practiceHref: trialNextPracticeHref(input.examSlug, input.fieldId),
  };
}

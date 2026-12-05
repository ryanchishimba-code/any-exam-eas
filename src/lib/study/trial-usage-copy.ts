import { TRIAL_LIFETIME_QUESTIONS } from "@/lib/billing-config";

function whole(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

/** "1 day" or "N days". Zero is "0 days". */
export function trialDayPhrase(days: number): string {
  const count = whole(days);
  return count === 1 ? "1 day" : `${count} days`;
}

/**
 * Compact trial banner.
 * "questions" agrees with the 100-question balance. The day count uses "1 day" or "N days".
 */
export function trialUsageCompactLine(
  remaining: number,
  days: number,
  limit = TRIAL_LIFETIME_QUESTIONS
): string {
  const left = whole(remaining);
  return `Trial: ${left} of ${whole(limit)} questions left · ${trialDayPhrase(days)} left`;
}

/** Full trial banner. "{used}/100 used · {days} day/days left". */
export function trialUsageFullLine(
  used: number,
  days: number,
  limit = TRIAL_LIFETIME_QUESTIONS
): string {
  const usedCount = whole(used);
  return `${usedCount}/${whole(limit)} used · ${trialDayPhrase(days)} left`;
}

/** Trial running-low state. Missing balance is not low. */
export function trialUsageRunningLow(remaining: number | null | undefined): boolean {
  if (remaining == null || !Number.isFinite(remaining)) return false;
  return Math.floor(remaining) <= 20;
}

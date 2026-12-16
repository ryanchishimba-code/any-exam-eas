/**
 * Proposed item logit from scored attempts.
 * Thin samples shrink toward zero. The bank tag is left alone.
 */

/** Scored attempts required before a logit is proposed. */
export const LOGIT_MIN_ATTEMPTS = 20;
/** Extra observations the shrink pretends were balanced at the practice line. */
export const LOGIT_SHRINK_N = 20;

export type LogitProposal = {
  id: string;
  answered: number;
  correct: number;
  logit: number;
};

/**
 * Positive means harder. Returns null until the attempt minimum is met.
 * The shrink is n / (n + shrink), so 20 attempts count half as much as a large sample.
 */
export function proposeDifficultyLogit(input: {
  correct: number;
  answered: number;
}): number | null {
  const answered = Math.floor(input.answered);
  if (!Number.isFinite(answered) || answered < LOGIT_MIN_ATTEMPTS) return null;
  const correct = Math.min(answered, Math.max(0, Math.floor(input.correct)));
  const incorrect = answered - correct;
  const raw = Math.log((incorrect + 0.5) / (correct + 0.5));
  return raw * (answered / (answered + LOGIT_SHRINK_N));
}

export function proposeDifficultyLogits(
  rows: readonly { id: string; correct: number; answered: number }[]
): LogitProposal[] {
  const proposals: LogitProposal[] = [];
  for (const row of rows) {
    const logit = proposeDifficultyLogit(row);
    if (logit == null) continue;
    proposals.push({
      id: row.id,
      answered: Math.floor(row.answered),
      correct: Math.min(Math.floor(row.answered), Math.max(0, Math.floor(row.correct))),
      logit,
    });
  }
  return proposals;
}

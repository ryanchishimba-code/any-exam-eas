/** Practice adaptive sitting. The stop uses a confidence interval around ability. */

import {
  adaptiveStopDecision,
  estimateAbility,
  PRACTICE_LINE_HEADLINE,
  practiceLineCall,
  practiceLineSentence,
  type AbilityBand,
  type PracticeLineCall,
  type ScoredResponse,
} from "@/lib/questions/adaptive-ability";

export type CatDifficulty = AbilityBand;

export type CatSessionState = {
  questionNumber: number;
  ability: number;
  /** Standard error of ability. Absent on sittings recorded before the practice line. */
  se?: number;
  /** Practice-line call. Absent on sittings recorded before the practice line. */
  call?: PracticeLineCall;
  responses?: ScoredResponse[];
  difficulty: CatDifficulty;
  correctCount: number;
  incorrectCount: number;
  isComplete: boolean;
  stopReason?: "minimum" | "maximum" | "confidence" | "time";
};

export const CAT_MIN_QUESTIONS = 85;
export const CAT_MAX_QUESTIONS = 150;

/** Official NCLEX-RN wall clock (Candidate Bulletin) — fixed regardless of item count. */
export const NCLEX_CAT_TIME_LIMIT_SEC = 5 * 60 * 60;

export function initCatSession(): CatSessionState {
  return {
    questionNumber: 0,
    ability: 0,
    se: 1,
    call: "too_close",
    responses: [],
    difficulty: "medium",
    correctCount: 0,
    incorrectCount: 0,
    isComplete: false,
  };
}

export function difficultyForQuestion(index: number): CatDifficulty {
  const band = index % 3;
  if (band === 0) return "easy";
  if (band === 1) return "medium";
  return "hard";
}

export function targetDifficulty(state: CatSessionState): CatDifficulty {
  if (state.ability >= 0.45) return "hard";
  if (state.ability <= -0.35) return "easy";
  return "medium";
}

export type CatUpdateOptions = {
  minItems?: number;
  maxItems?: number;
  logit?: number | null;
  caseOpen?: boolean;
  timeUp?: boolean;
};

export function updateCatSession(
  state: CatSessionState,
  correct: boolean,
  questionDifficulty: CatDifficulty,
  options?: CatUpdateOptions
): CatSessionState {
  const responses: ScoredResponse[] = [
    ...(state.responses ?? []),
    { correct, band: questionDifficulty, logit: options?.logit },
  ];
  const { theta, se } = estimateAbility(responses);
  const decision = adaptiveStopDecision({
    answered: responses.length,
    minItems: options?.minItems ?? CAT_MIN_QUESTIONS,
    maxItems: options?.maxItems ?? CAT_MAX_QUESTIONS,
    theta,
    se,
    caseOpen: options?.caseOpen === true,
    timeUp: options?.timeUp === true,
  });
  const ability = theta;
  return {
    questionNumber: responses.length,
    ability,
    se,
    call: decision.call,
    responses,
    difficulty: targetDifficulty({ ...state, ability }),
    correctCount: state.correctCount + (correct ? 1 : 0),
    incorrectCount: state.incorrectCount + (correct ? 0 : 1),
    isComplete: decision.stop,
    stopReason: decision.reason,
  };
}

/** Sitting call. Older states without a call keep the previous practice-band words. */
export function catPracticeBand(state: CatSessionState): {
  label: string;
  hint: string;
} {
  const call =
    state.call ??
    (typeof state.se === "number" ? practiceLineCall(state.ability, state.se) : null);
  if (call) {
    return {
      label: PRACTICE_LINE_HEADLINE[call],
      hint: practiceLineSentence({
        call,
        answered: state.questionNumber,
        stopReason: state.stopReason,
      }),
    };
  }
  const total = state.correctCount + state.incorrectCount;
  const accuracy = total > 0 ? state.correctCount / total : 0;
  if (accuracy >= 0.78 && state.ability >= 0.35) {
    return {
      label: "Strong practice band",
      hint: "You answered most items correctly at mixed difficulty. Keep drilling weak topics.",
    };
  }
  if (accuracy >= 0.62) {
    return {
      label: "Developing practice band",
      hint: "Solid effort — review rationales for missed items and retry weak-area mode.",
    };
  }
  return {
    label: "Building practice band",
    hint: "Focus on tutor mode and foundational topics before another adaptive block.",
  };
}

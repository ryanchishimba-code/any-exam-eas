import type { ExamSlug } from "@/types/edtech";
import type { CatSessionState } from "@/lib/questions/cat-engine";

/** User-selected exam length preset on the launcher. */
export type FullExamLengthPreset = "50" | "100" | "full";

/** Persisted NCLEX practice-CAT outcome (not a pass/fail prediction). */
export type FullExamCatOutcome = CatSessionState & {
  practiceBand: { label: string; hint: string };
  /** Profile that ran this sitting. */
  profileId?: string;
  itemCount?: number;
};

export type FullExamSessionConfig = {
  lengthPreset: FullExamLengthPreset;
  questionCount: number;
  timed: boolean;
  timeLimitSec: number;
  adaptive: boolean;
  /**
   * Full exam picks the next item during the sitting.
   * Sprints and a fixed NCLEX length leave this off.
   */
  liveAdaptive?: boolean;
  /** NCLEX minimum (85) vs maximum (150) CAT-style length. */
  nclexLength?: "minimum" | "maximum";
  /** Blueprint category ids/labels to focus — omit for full board topic mix. */
  focusAreas?: string[];
  /** NCLEX rule-based CAT simulation (85–150Q stop rules). */
  nclexCat?: boolean;
  /** Full NCLEX and CAT: answers lock on Next. Timing and labels follow this flag. */
  nclexExamMode?: boolean;
  /**
   * Unfolding-case layout for every NCLEX nursing sitting.
   * Separate from exam mode, so a 50- or 100-question sitting keeps its clock and answer edits.
   */
  nclexCaseShape?: boolean;
  /** Keeps delivery-time option order stable when a sitting is resumed. */
  optionShuffleSeed?: number;
  /** Hide score summary — weak-area remediation only. */
  silentReview?: boolean;
};

export type FullExamBowTieSnapshot = {
  condition?: string;
  conditionOptions?: string[];
  actions?: string[];
  monitors?: string[];
};

export type FullExamQuestion = {
  id: string;
  question: string;
  /** Patient case shown above the prompt. Omitted when the item has no vignette. */
  vignette?: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  topicCategory?: string;
  subjectId?: string;
  blueprintDomain?: string;
  blueprintTopic?: string;
  ngnFormat?: string;
  bowTie?: FullExamBowTieSnapshot;
  /** Unfolding-case step, when this item is part of a case. */
  caseStep?: number;
};

export type FullExamAnswerState = {
  selected: string[];
  eliminated: string[];
  flagged: boolean;
  notes: string;
};

export type FullExamTopicBreakdown = {
  topic: string;
  correct: number;
  /** Answered items in this topic. Percentages use this, not the unattempted form. */
  total: number;
  /** Delivered items in this topic with no saved selection. */
  unanswered?: number;
  pct: number;
};

export type FullExamQuestionSnapshot = {
  id: string;
  question: string;
  vignette?: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  topicCategory?: string;
  subjectId?: string;
  blueprintDomain?: string;
  blueprintTopic?: string;
  ngnFormat?: string;
  bowTie?: FullExamBowTieSnapshot;
  caseStep?: number;
};

export type FullExamResultsAnalysis = {
  sessionConfig: FullExamSessionConfig;
  timeUsedSec: number;
  /** First paint of the sitting in this tab. Survives a late session stamp. */
  clientOpenedAt?: string;
  topicBreakdown: FullExamTopicBreakdown[];
  questionIds: string[];
  questionSnapshots: FullExamQuestionSnapshot[];
  summary: string;
  /** Set when the student or the timer stopped the simulation before submit. */
  endedEarly?: boolean;
  /** Scored selections written at completion. Blanks are not included. */
  answeredCount?: number;
  /** Present when the session ran live NCLEX practice CAT stop rules. */
  catOutcome?: FullExamCatOutcome;
};

export type FullExamSlug = ExamSlug;

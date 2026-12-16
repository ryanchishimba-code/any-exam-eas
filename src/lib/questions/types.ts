import type { ExamQuestion } from "@/lib/ai";

/** Supported presentation types (extensible). */
export type StudyQuestionType =
  | "multiple_choice"
  | "true_false"
  | "select_all"
  | "short_answer"
  | "matching"
  | "ordered_response"
  | "fill_blank"
  | "calculation"
  | "image_interpretation"
  | "chart_table"
  | "clinical_reasoning"
  | "bow_tie"
  | "matrix"
  | "highlight"
  | "unfolding_case"
  | "k_type"
  | "drag_drop";

export type StudyMode =
  | "practice"
  | "rapid"
  | "timed"
  | "adaptive"
  | "tutor"
  | "weak_area"
  | "review_incorrect"
  | "mock"
  | "cat";

/** Rich explanation payload for tutor mode & review. */
export type QuestionExplanation = {
  summary: string;
  whyCorrect: string;
  whyIncorrect?: Record<string, string>;
  keyTakeaways?: string[];
  pearls?: string[];
  relatedConcepts?: string[];
  difficultyLabel?: string;
};

export type ConfidenceLevel = 1 | 2 | 3 | 4 | 5;

export type StudyQuestion = {
  id: string;
  sourceIndex: number;
  type: StudyQuestionType;
  stem: string;
  /** Case vignette shown above the stem (NGN / clinical items). */
  vignette?: string;
  ngnFormat?: string;
  ngnPayload?: Record<string, unknown>;
  caseStep?: number;
  options: string[];
  correctAnswers: string[];
  explanation: string;
  explanationDetail?: QuestionExplanation;
  clinicalReasoning?: string;
  distractorRationale?: Record<string, string>;
  references?: string[];
  /** Title plus link. Shown under the rationale when the item has them. */
  citations?: import("@/lib/questions/study-citations").StudyCitation[];
  /** Citation shown on the item when the bank has one. */
  sourceLabel?: string;
  sourceUrl?: string;
  /** ISO timestamp of the last editorial review, when recorded. */
  reviewedAt?: string;
  solutionSteps?: string[];
  markedForReview?: boolean;
  imageUrl?: string;
  chartData?: Record<string, unknown>;
  tags?: string[];
  highYield?: boolean;
  field?: string;
  subjectId?: string;
  /** Blueprint category label or subject slug from the bank. */
  topicCategory?: string;
  blueprintDomain?: string;
  blueprintTopic?: string;
  bankItemId?: string;
  /** Schedule row behind a sibling that was served in its place. */
  reviewScheduleItemId?: string;
  difficulty?: string;
  /** Stored bank difficulty. Absent when the row has no difficulty field. */
  storedDifficulty?: number;
  qualityScore?: number;
  /** Expert-tier rationale — lazy-rendered in Expert view. */
  expertRationale?: import("@/lib/engine/rationale/expert-rationale-types").ExpertStructuredRationale;
};

export type SessionAnswer = {
  selected: string[];
  revealed: boolean;
  correct: boolean | null;
  confidence?: ConfidenceLevel;
  durationMs?: number;
  /** Passed with Next before an answer was checked. Still in the session. */
  unanswered?: boolean;
};

export type AdaptiveSessionMeta = {
  sessionRationale?: string;
  questionReasoning?: Record<string, string>;
  recommendedDifficulty?: string;
  /**
   * Full open-remediation queue for this launch. The sitting may be shorter.
   * Same servable count the dashboard shows as open remediations.
   */
  openQueueTotal?: number;
  /**
   * Present when this sitting is the dashboard daily set.
   * Topic hrefs are Deep Dive when that board has one, otherwise a topic bank.
   */
  todaySet?: {
    examSlug: string;
    target: number;
    tomorrowCount: number;
    topics: Record<string, { id: string; label: string; href: string }>;
  };
};

export type StudySessionState = {
  sessionId: string;
  mode: StudyMode;
  field: string;
  subjectId?: string;
  sourceType: "exam" | "bank" | "quilt";
  sourceId?: string;
  order: string[];
  currentIndex: number;
  answers: Record<string, SessionAnswer>;
  startedAt: string;
  updatedAt: string;
  timedSecondsPerQuestion?: number;
  /** Board-style timed sessions use one countdown for the whole exam. */
  timedSessionSeconds?: number;
  adaptiveMeta?: AdaptiveSessionMeta;
  /** Set when the student launched an NGN or case set. */
  practiceFormat?: "ngn" | "case";
};

export type SessionSummary = {
  total: number;
  answered: number;
  correct: number;
  accuracy: number;
  avgConfidence: number | null;
  avgDurationMs: number | null;
};

export type RawQuestionInput = ExamQuestion & {
  bankItemId?: string;
  reviewScheduleItemId?: string;
  field?: string;
  subjectId?: string;
  expertRationale?: import("@/lib/engine/rationale/expert-rationale-types").ExpertStructuredRationale;
};

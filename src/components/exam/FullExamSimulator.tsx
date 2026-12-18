"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Flag,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  StickyNote,
  PanelRightClose,
  PanelRightOpen
} from "lucide-react";
import { FloatingTimer } from "@/components/exam/FloatingTimer";
import { ExamActionBar } from "@/components/exam/ExamActionBar";
import { PauseExamDialog } from "@/components/exam/PauseExamDialog";
import { ExamCalculator } from "@/components/exam/ExamCalculator";
import { TimeUpDialog } from "@/components/exam/TimeUpDialog";
import { Progress } from "@/components/ui/progress";
import { QuestionRenderer } from "@/components/study/questions/QuestionRenderer";
import {
  ReportQuestionDialog,
  buildReportContext
} from "@/components/study/ReportQuestionDialog";
import { EXAM_CATALOG } from "@/lib/edtech/exams";
import {
  deserializeExamSelection,
  serializeCorrectAnswer,
  serializeExamSelection
} from "@/lib/full-exam/answer-serialize";
import {
  isNaturalCatStop,
  practiceResultsTotals,
  practiceScorePercent
} from "@/lib/full-exam/administered-score";
import { adaptiveExamProfile, type AdaptiveExamProfile } from "@/lib/full-exam/adaptive-profile";
import { pickAdaptiveNext, sequentialCaseOpen } from "@/lib/full-exam/adaptive-pick";
import { fullExamResultsHref } from "@/lib/full-exam/config";
import { nclexCatQuestionRange, nclexFullPracticeLengthLabel } from "@/lib/full-exam/nclex-length-label";
import {
  fullExamSubmitEndedEarly,
  shouldOfferFullExamReviewSubmit
} from "@/lib/full-exam/submit-intent";
import { sittingAskKey, sittingCapEntityKey, sittingCapTags } from "@/lib/exam-prep/entity-cap";
import { narrowTopicKey } from "@/lib/exam-prep/narrow-topic";
import { assignSittingClusters } from "@/lib/exam-prep/sitting-clusters";
import { fullExamTimeUsedSec } from "@/lib/full-exam/time-used";
import { naplexBreakLabel, nextNaplexBreakMark } from "@/lib/full-exam/naplex-breaks";
import { nextPanceBreakMark, panceBlockLabel } from "@/lib/full-exam/pance-breaks";
import { studentFacingConceptLabel } from "@/lib/learning/concept-labels";
import { patchCompleteExamSession } from "@/lib/full-exam/complete-exam-client";
import { restoreCatSessionFromAnswers } from "@/lib/full-exam/restore-cat-session";
import { takeFullExamSessionPayload } from "@/lib/full-exam/session-payload-cache";
import { buildTopicBreakdown } from "@/lib/full-exam/topic-breakdown";
import { mergeExamAnswers } from "@/lib/exam-sessions/scoring";
import type { ExamAnswerRecord } from "@/lib/exam-sessions/service";
import { parseBowTieLayout, parseMatrixKey, toggleBowTieSelection } from "@/lib/questions/ngn-structures";
import { isAnswerCorrect } from "@/lib/questions/prepare";
import { mapApiQuestionsToStudy } from "@/lib/questions/map-api-questions";
import { getSequentialSetContext } from "@/lib/questions/sequential-sets";
import { examAnswerEditable, lockAnswerOnNext } from "@/lib/full-exam/nclex-exam-labels";
import {
  CAT_MAX_QUESTIONS,
  CAT_MIN_QUESTIONS,
  catPracticeBand,
  initCatSession,
  updateCatSession,
  type CatDifficulty,
  type CatSessionState
} from "@/lib/questions/cat-engine";
import { mapDifficultyToCatBand, pickCatNext, type CatFormatHint } from "@/lib/questions/cat-select";
import { cappedNgnTargetRatio } from "@/lib/full-exam/nclex-cat-ngn";
import {
  catInExamTip,
  catSessionStopSummary
} from "@/lib/questions/cat-psychology";
import { analytics } from "@/lib/analytics";
import type { RawQuestionInput, StudyQuestion } from "@/lib/questions/types";
import type { ExamSlug } from "@/types/edtech";
import type {
  FullExamAnswerState,
  FullExamCatOutcome,
  FullExamSessionConfig
} from "@/types/full-exam";
import { ExamLoadingProgress } from "@/components/exam/ExamLoadingProgress";
import { useLongRunningProgress } from "@/hooks/use-long-running-progress";
import { examHeaderShowsStudyHints } from "@/lib/full-exam/exam-header-hints";
import { feUi } from "@/lib/study/full-exam-ui";
import { cn } from "@/lib/utils";

const ENCOURAGEMENT = [
  "You're doing great — stay focused.",
  "One question at a time. You've prepared for this.",
  "Trust your training — read carefully, then commit.",
  "Steady pace wins. Flag anything uncertain and move on.",
];

const NGN_STUDY_TYPES = new Set([
  "select_all",
  "bow_tie",
  "matrix",
  "highlight",
  "ordered_response",
  "drag_drop",
  "unfolding_case",
]);

type CatPoolItem = StudyQuestion & {
  difficultyBand: CatDifficulty;
  role?: "case" | "knowledge" | "bow_tie" | "trend" | null;
  calculation?: boolean;
  blueprintKey?: string | null;
  logit?: number | null;
  active?: boolean;
  qaPassed?: boolean;
  codeHidden?: boolean;
  ngn?: boolean;
  setId?: string;
  stepIndex?: number;
  narrowTopic?: string | null;
  entityKey?: string | null;
  askKey?: string | null;
  clusterId?: string | null;
  drugKeys?: readonly string[] | null;
  conditionKey?: string | null;
  conditionKeys?: readonly string[] | null;
  repeatKeys?: readonly string[] | null;
};

function pickFromExamPool(
  profile: AdaptiveExamProfile,
  state: CatSessionState,
  pool: readonly CatPoolItem[],
  used: ReadonlySet<string>,
  delivered: readonly CatPoolItem[]
): CatPoolItem | null {
  return pickAdaptiveNext<CatPoolItem>({
    state,
    pool,
    used,
    delivered,
    weights: profile.weights,
    calculationShare: profile.calculationShare,
    plannedLength: profile.maxItems,
    shape: profile.shape
      ? (context) => (profile.shape?.(context) as CatPoolItem | null) ?? null
      : null,
    reserved: profile.reserved,
  });
}

function narrowTopicForQuestion(question: StudyQuestion): string | null {
  return narrowTopicKey({
    text: [question.vignette, question.stem].filter(Boolean).join(" "),
    topicCategory: question.topicCategory,
    blueprintTopic: question.blueprintTopic,
    subjectId: question.subjectId,
    tags: question.tags
});
}

function examOpenedAtMs(sessionId: string): number {
  const key = `aee-exam-opened:${sessionId}`;
  const now = Date.now();
  if (typeof window === "undefined") return now;
  try {
    const prev = Number(window.sessionStorage.getItem(key));
    if (Number.isFinite(prev) && prev > 0) return prev;
    window.sessionStorage.setItem(key, String(now));
  } catch {
    // private mode
  }
  return now;
}

function catFormatFields(question: StudyQuestion): Pick<CatPoolItem, "ngn" | "setId" | "stepIndex"> {
  const payload = question.ngnPayload as { setId?: string; stepIndex?: number; kind?: string } | undefined;
  const sequential =
    Boolean(payload?.setId) &&
    (payload?.kind === "sequential" || typeof payload?.stepIndex === "number");
  const dropdown = payload?.kind === "dropdown" || question.ngnFormat === "dropdown";
  return {
    ngn:
      (question.type === "select_all"
        ? question.correctAnswers.length >= 2
        : NGN_STUDY_TYPES.has(question.type)) ||
      sequential ||
      dropdown,
    setId: sequential ? payload?.setId : undefined,
    stepIndex: sequential ? payload?.stepIndex : undefined
};
}

function catFormatHint(pool: CatPoolItem[], delivered: StudyQuestion[]): CatFormatHint {
  const eligible = pool.filter((item) => item.ngn).length;
  return {
    ngnTargetRatio: eligible === 0 ? 0 : cappedNgnTargetRatio(eligible, pool.length),
    delivered: delivered.map((question) => {
      const tagged = question as StudyQuestion & Partial<CatPoolItem>;
      return {
        id: question.id,
        ...catFormatFields(question),
        narrowTopic: tagged.narrowTopic ?? narrowTopicForQuestion(question),
        entityKey: tagged.entityKey,
        askKey: tagged.askKey,
        clusterId: tagged.clusterId,
        drugKeys: tagged.drugKeys,
        conditionKey: tagged.conditionKey,
        conditionKeys: tagged.conditionKeys,
        repeatKeys: tagged.repeatKeys
};
    })
};
}

type Props = {
  sessionId: string;
  examSlug: ExamSlug;
  fieldId: string;
  config: FullExamSessionConfig;
  initialAnswers?: ExamAnswerRecord[];
  /** Picked item ids, including the current item that may not be answered yet. */
  initialServedIds?: string[];
  startedAt?: string | Date | null;
  /** First question index that can still be changed. Earlier answered items stay locked. */
  initialLockedThrough?: number;
};

function defaultAnswer(): FullExamAnswerState {
  return { selected: [], eliminated: [], flagged: false, notes: "" };
}

function hasSelection(selected: string[]): boolean {
  return selected.length > 0;
}

function questionTopicFields(q: StudyQuestion) {
  return {
    topicCategory: q.topicCategory || q.subjectId,
    subjectId: q.subjectId,
    blueprintDomain: q.blueprintDomain,
    blueprintTopic: q.blueprintTopic
};
}

function initialRemainingSec(
  config: FullExamSessionConfig,
  startedAt?: string | Date | null
): number {
  if (!config.timed || config.timeLimitSec <= 0) return config.timeLimitSec;
  if (!startedAt) return config.timeLimitSec;
  const elapsed = Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000);
  return Math.max(0, config.timeLimitSec - elapsed);
}

function hydrateAnswers(records: ExamAnswerRecord[]): Record<number, FullExamAnswerState> {
  const out: Record<number, FullExamAnswerState> = {};
  for (const a of records) {
    out[a.questionIndex] = {
      selected: deserializeExamSelection(a.selected),
      eliminated: a.eliminated ?? [],
      flagged: a.flagged ?? false,
      notes: a.notes ?? ""
};
  }
  return out;
}

export function FullExamSimulator({
  sessionId,
  examSlug,
  fieldId,
  config,
  initialAnswers = [],
  initialServedIds = [],
  startedAt = null,
  initialLockedThrough = 0
}: Props) {
  const router = useRouter();
  const exam = EXAM_CATALOG[examSlug];
  const isCatMode = Boolean(config.nclexCat);
  const liveAdaptive = Boolean(config.liveAdaptive);
  const showStudyHints = examHeaderShowsStudyHints(config);
  const adaptiveProfile = useMemo(
    () => (liveAdaptive ? adaptiveExamProfile({ examSlug, fieldId }) : null),
    [liveAdaptive, examSlug, fieldId]
  );

  const [questions, setQuestions] = useState<StudyQuestion[]>([]);
  const [catPool, setCatPool] = useState<CatPoolItem[]>([]);
  const [catState, setCatState] = useState<CatSessionState>(() => initCatSession());
  const [catCommittedCount, setCatCommittedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, FullExamAnswerState>>(() =>
    hydrateAnswers(initialAnswers)
  );
  const answersRef = useRef(answers);
  const persistSeqRef = useRef<Record<number, number>>({});
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);
  const [remainingSec, setRemainingSec] = useState(() =>
    initialRemainingSec(config, startedAt)
  );
  const [elapsedSec, setElapsedSec] = useState(() => {
    if (config.timed || !startedAt) return 0;
    return Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000);
  });
  const [paused, setPaused] = useState(false);
  const [pauseDialog, setPauseDialog] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [nextHint, setNextHint] = useState<string | null>(null);
  const [submitPhase, setSubmitPhase] = useState<"idle" | "finalizing" | "grading">("idle");
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [breakMark, setBreakMark] = useState<number | null>(null);
  const offeredBreaksRef = useRef(new Set<number>());
  const scoreProgress = useLongRunningProgress(submitting, {
    steps: [
      { at: 0, label: "Saving your answers…" },
      { at: 20, label: "Scoring each question…" },
      { at: 55, label: "Building the area breakdown…" },
      { at: 75, label: "Still scoring. A full exam takes a minute…" },
    ],
  });
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [phase, setPhase] = useState<"exam" | "review">("exam");
  const [hasEnteredReview, setHasEnteredReview] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [catTipDismissed, setCatTipDismissed] = useState(false);
  const [lockedThrough, setLockedThrough] = useState(initialLockedThrough);
  const examMode = Boolean(config.nclexExamMode || liveAdaptive);
  const examNextRef = useRef<() => void>(() => undefined);
  const [encouragement] = useState(
    () => ENCOURAGEMENT[Math.floor(Math.random() * ENCOURAGEMENT.length)]
  );
  const loadProgress = useLongRunningProgress(loading);
  const catStartedTracked = useRef(false);
  const catStoppedTracked = useRef(false);

  const pauseAccumSec = useRef(0);
  const openedAtMs = useRef(0);
  if (openedAtMs.current === 0) openedAtMs.current = examOpenedAtMs(sessionId);
  const firstAnsweredAt = useRef<Record<number, string>>(
    Object.fromEntries(
      initialAnswers
        .filter((row) => row.answeredAt)
        .map((row) => [row.questionIndex, row.answeredAt])
    )
  );
  const rememberAnsweredAt = useCallback((qi: number) => {
    if (!firstAnsweredAt.current[qi]) {
      firstAnsweredAt.current[qi] = new Date().toISOString();
    }
  }, []);
  const patchAnswerState = useCallback(
    (qi: number, patch: Partial<FullExamAnswerState>) => {
      const prev = answersRef.current;
      const next = { ...prev[qi] ?? defaultAnswer(), ...patch };
      const merged = { ...prev, [qi]: next };
      answersRef.current = merged;
      setAnswers(merged);
      return next;
    },
    []
  );
  const pauseStarted = useRef<number | null>(null);

  const current = questions[index];
  const currentAnswer = answers[index] ?? defaultAnswer();
  const sequentialContext = useMemo(
    () =>
      current
        ? getSequentialSetContext(current, questions, {})
        : null,
    [current, questions]
  );
  const flaggedIndices = useMemo(
    () =>
      Object.entries(answers)
        .filter(([, a]) => a.flagged)
        .map(([i]) => Number(i)),
    [answers]
  );

  const persistedAnsweredCount = useMemo(
    () => initialAnswers.filter((row) => hasSelection(deserializeExamSelection(row.selected))).length,
    [initialAnswers]
  );

  const answeredCount = useMemo(
    () => Object.values(answers).filter((a) => hasSelection(a.selected)).length,
    [answers]
  );

  const displayAnsweredCount = loading
    ? Math.max(answeredCount, persistedAnsweredCount)
    : answeredCount;

  const unansweredIndices = useMemo(
    () =>
      questions
        .map((_, i) => (!hasSelection(answers[i]?.selected ?? []) ? i : -1))
        .filter((i) => i >= 0),
    [questions, answers]
  );

  useEffect(() => {
    let cancelled = false;

    async function loadQuestions() {
      setLoading(true);
      setLoadError(null);

      const expectedCount = config.questionCount;

      function mapLoadedQuestions(
        apiQuestions: RawQuestionInput[],
        bankIds: string[]
      ): StudyQuestion[] {
        const raw: RawQuestionInput[] = apiQuestions.map((q, i) => ({
          ...q,
          field: fieldId,
          bankItemId: bankIds[i] ?? q.bankItemId
}));
        const prepared = mapApiQuestionsToStudy(raw, { shuffleOptions: false });
        const delivered = prepared.slice(0, expectedCount);
        if (isCatMode) {
          if (delivered.length < CAT_MIN_QUESTIONS) {
            throw new Error(
              `Practice CAT needs at least ${CAT_MIN_QUESTIONS} questions but received ${delivered.length}. Try again shortly.`
            );
          }
        } else if (delivered.length !== expectedCount) {
          throw new Error(
            `Expected ${expectedCount} questions but received ${delivered.length}. Try again in a moment or choose a shorter exam length.`
          );
        }
        return delivered.map((q, i) => ({
          ...q,
          id: bankIds[i] ?? q.bankItemId ?? q.id,
          bankItemId: bankIds[i] ?? q.bankItemId,
          field: fieldId
}));
      }

      async function applyLoaded(items: StudyQuestion[]) {
        if (isCatMode || config.nclexExamMode || config.liveAdaptive) {
          const clusters = assignSittingClusters(
            items.map((q) => ({
              id: q.id,
              question: q.stem,
              vignette: q.vignette,
              options: q.options,
              correctAnswer: q.correctAnswers.join("|||"),
              explanation: q.explanation
}))
          );
          const pool: CatPoolItem[] = items.map((q, i) => {
            const text = [q.vignette, q.stem].filter(Boolean).join("\n");
            const source = {
              question: q.stem,
              vignette: q.vignette,
              scenario: q.vignette,
              options: q.options,
              correctAnswer: q.correctAnswers.join("|||"),
              subjectId: q.subjectId,
              topicCategory: q.topicCategory,
              blueprintTopic: q.blueprintTopic,
              tags: q.tags,
              ngnPayload: q.ngnPayload,
              chartData: q.chartData
};
            const tagged = adaptiveExamProfile({ examSlug, fieldId })?.tag({
              ...q,
              setId: catFormatFields(q).setId,
              stepIndex: catFormatFields(q).stepIndex,
            });
            const format = catFormatFields(q);
            return {
              ...q,
              ...format,
              narrowTopic: narrowTopicForQuestion(q),
              difficultyBand: mapDifficultyToCatBand(q.storedDifficulty ?? q.difficulty, i),
              role: tagged?.role,
              calculation: tagged?.calculation ?? false,
              blueprintKey: tagged?.blueprintKey ?? null,
              verified: Boolean(q.citations?.length),
              entityKey: sittingCapEntityKey(source, fieldId),
              askKey: sittingAskKey(q.stem) ?? sittingAskKey(text),
              clusterId: clusters[i],
              ...sittingCapTags(source, fieldId)
};
          });
          const profile = config.liveAdaptive ? adaptiveExamProfile({ examSlug, fieldId }) : null;
          if (config.liveAdaptive && profile) {
            setCatPool(pool);
            const restored = restoreCatSessionFromAnswers({
              pool,
              records: initialAnswers,
              servedIds: initialServedIds,
              update: { minItems: profile.minItems, maxItems: profile.maxItems },
              bandForQuestion: (q) => mapDifficultyToCatBand(q.storedDifficulty ?? q.difficulty, 0),
            });
            if (restored) {
              Object.assign(serverCorrectRef.current, restored.serverCorrect);
              setCatState(restored.catState);
              setCatCommittedCount(restored.committed);
              setLockedThrough(initialLockedThrough);
              setQuestions(restored.questions);
              setIndex(restored.index);
              setAnswers((prev) => ({ ...prev, ...hydrateAnswers(initialAnswers) }));
              return;
            }
            const first = pickFromExamPool(profile, initCatSession(), pool, new Set(), []);
            if (!first) {
              throw new Error("Could not start the practice exam — empty question pool.");
            }
            setCatState(initCatSession());
            setCatCommittedCount(0);
            setLockedThrough(initialLockedThrough);
            setQuestions([first]);
            setIndex(0);
            await fetch(`/api/exam-sessions/${sessionId}/answer`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ servedQuestionIds: [first.bankItemId ?? first.id] }),
            });
            return;
          }
          if (config.nclexExamMode) {
            setCatPool(isCatMode ? pool : []);
            setCatState(initCatSession());
            setCatCommittedCount(0);
            setLockedThrough(initialLockedThrough);
            setQuestions(items);
            setIndex(0);
            return;
          }
          setCatPool(pool);
          const restored = restoreCatSessionFromAnswers({
            pool,
            records: initialAnswers,
            bandForQuestion: (q) => mapDifficultyToCatBand(q.storedDifficulty ?? q.difficulty, 0)
});
          if (restored) {
            Object.assign(serverCorrectRef.current, restored.serverCorrect);
            setCatState(restored.catState);
            setCatCommittedCount(restored.committed);
            setQuestions(restored.questions);
            setIndex(restored.index);
            setAnswers((prev) => ({ ...prev, ...hydrateAnswers(initialAnswers) }));
            return;
          }
          const first = pickCatNext(initCatSession(), pool, new Set(), Math.random, catFormatHint(pool, []));
          if (!first) {
            throw new Error("Could not start practice CAT — empty question pool.");
          }
          setCatState(initCatSession());
          setCatCommittedCount(0);
          setQuestions([first]);
          setIndex(0);
          return;
        }
        setCatPool([]);
        setCatState(initCatSession());
        setCatCommittedCount(0);
        setQuestions(items);
      }

      const cached = takeFullExamSessionPayload(sessionId);
      if (cached?.questions?.length && cached.questions.length >= expectedCount) {
        try {
          const items = mapLoadedQuestions(
            cached.questions as RawQuestionInput[],
            cached.bankItemIds
          );
          if (!cancelled) await applyLoaded(items);
          return;
        } catch (e) {
          if (!cancelled) {
            setLoadError(e instanceof Error ? e.message : "Could not load exam questions.");
            setQuestions([]);
          }
          return;
        } finally {
          if (!cancelled) setLoading(false);
        }
      }

      try {
        const prefetchRes = await fetch(`/api/full-exam/${sessionId}/questions`, {
          cache: "no-store"
});
        if (prefetchRes.ok) {
          const prefetchData = (await prefetchRes.json()) as {
            questions?: RawQuestionInput[];
            bankItemIds?: string[];
          };
          if (prefetchData.questions?.length) {
            const items = mapLoadedQuestions(
              prefetchData.questions,
              prefetchData.bankItemIds ?? []
            );
            if (!cancelled) await applyLoaded(items);
            return;
          }
        }
      } catch {
        // Prefetch failed — do not re-compose via /api/questions (adds 30–90s).
      }

      if (!cancelled) {
        setLoadError(
          "Could not load this exam session. Try again."
        );
        setQuestions([]);
      }
    }

    void loadQuestions().finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [
    examSlug,
    fieldId,
    config.questionCount,
    config.adaptive,
    config.nclexLength,
    config.focusAreas,
    config.nclexCat,
    config.nclexExamMode,
    config.liveAdaptive,
    loadAttempt,
    sessionId,
    isCatMode,
    initialLockedThrough,
    initialAnswers,
    initialServedIds,
  ]);

  // Practice CAT telemetry — start once the first item is ready.
  useEffect(() => {
    if (!isCatMode || loading || questions.length === 0 || catStartedTracked.current) return;
    catStartedTracked.current = true;
    analytics.ctaClicked("nclex_cat_started", "full_exam_cat");
  }, [isCatMode, loading, questions.length]);

  useEffect(() => {
    if (!config.timed || loading || breakMark != null) return;
    const elapsed = Math.max(0, config.timeLimitSec - remainingSec);
    const mark =
      examSlug === "naplex" && config.timeLimitSec >= 6 * 60 * 60
        ? nextNaplexBreakMark(elapsed, offeredBreaksRef.current)
        : examSlug === "pance" && config.questionCount >= 300
          ? nextPanceBreakMark(elapsed, offeredBreaksRef.current)
          : null;
    if (mark == null) return;
    offeredBreaksRef.current.add(mark);
    if (pauseStarted.current == null) pauseStarted.current = Date.now();
    setBreakMark(mark);
    setPaused(true);
  }, [examSlug, config.timed, config.timeLimitSec, config.questionCount, loading, remainingSec, breakMark]);

  useEffect(() => {
    if (loading || submitting || paused) return;

    function syncClock() {
      const anchor = startedAt ?? new Date(openedAtMs.current).toISOString();
      const used = fullExamTimeUsedSec({
        startedAt: anchor,
        nowMs: Date.now(),
        pausedSec: pauseAccumSec.current,
        fallbackSec: 0,
        openedAtMs: openedAtMs.current
});
      if (config.timed && config.timeLimitSec > 0) {
        const left = Math.max(0, config.timeLimitSec - used);
        setRemainingSec((prev) => {
          const next = Math.min(prev, left);
          if (next <= 0) setTimeUp(true);
          return next;
        });
      } else {
        setElapsedSec((prev) => Math.max(prev, used));
      }
    }

    syncClock();
    const tick = setInterval(syncClock, 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") syncClock();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", syncClock);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", syncClock);
    };
  }, [loading, submitting, paused, config.timed, config.timeLimitSec, startedAt]);

  const serverCorrectRef = useRef<Record<number, boolean>>({});
  const [, setServerGradeTick] = useState(0);

  const persistAnswer = useCallback(
    async (qi: number, state: FullExamAnswerState): Promise<boolean | null> => {
      const q = questions[qi];
      if (!q) return null;
      if (!hasSelection(state.selected) && !state.flagged && !state.notes) return null;

      const persistSeq = (persistSeqRef.current[qi] ?? 0) + 1;
      persistSeqRef.current[qi] = persistSeq;

      const selectedSerialized = serializeExamSelection(q, state.selected);
      const res = await fetch(`/api/exam-sessions/${sessionId}/answer`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionIndex: qi,
          questionId: q.bankItemId ?? q.id,
          selected: selectedSerialized,
          flagged: state.flagged,
          eliminated: state.eliminated,
          notes: state.notes,
          topicCategory: questionTopicFields(q).topicCategory,
          persistSeq
} satisfies Partial<ExamAnswerRecord>)
});
      if (!res.ok) return null;
      if (persistSeqRef.current[qi] !== persistSeq) return null;
      const data = (await res.json().catch(() => null)) as {
        answers?: ExamAnswerRecord[];
      } | null;
      const saved = data?.answers?.find((answer) => answer.questionIndex === qi);
      if (saved && hasSelection(state.selected)) {
        if (persistSeqRef.current[qi] !== persistSeq) return null;
        serverCorrectRef.current[qi] = saved.correct === true;
        setServerGradeTick((tick) => tick + 1);
        return saved.correct === true;
      }
      return null;
    },
    [questions, sessionId]
  );

  const bandForQuestion = useCallback(
    (q: StudyQuestion): CatDifficulty => {
      const fromPool = catPool.find((p) => p.id === q.id);
      return fromPool?.difficultyBand ?? mapDifficultyToCatBand(q.difficulty, 0);
    },
    [catPool]
  );

  /** Feed answered items into the CAT engine up through `throughIndex` (inclusive). */
  const commitCatThrough = useCallback(
    (
      throughIndex: number,
      state: CatSessionState,
      committed: number,
      qs: StudyQuestion[],
      ans: Record<number, FullExamAnswerState>
    ): { state: CatSessionState; committed: number } => {
      let nextState = state;
      let nextCommitted = committed;
      for (let i = nextCommitted; i <= throughIndex && i < qs.length; i++) {
        const q = qs[i];
        const a = ans[i] ?? defaultAnswer();
        if (!q || !hasSelection(a.selected)) break;
        const serverKnown = serverCorrectRef.current[i];
        const correct =
          serverKnown === true
            ? true
            : serverKnown === false
              ? false
              : isAnswerCorrect(q, a.selected);
        const tagged = q as CatPoolItem;
        nextState = updateCatSession(nextState, correct, bandForQuestion(q), {
          minItems: adaptiveProfile?.minItems,
          maxItems: adaptiveProfile?.maxItems,
          logit: tagged.logit,
          caseOpen: sequentialCaseOpen(tagged, catPool),
        });
        nextCommitted = i + 1;
      }
      return { state: nextState, committed: nextCommitted };
    },
    [adaptiveProfile, bandForQuestion, catPool]
  );

  const goToCatReview = useCallback((state: CatSessionState) => {
    setCatState(state);
    setHasEnteredReview(true);
    setPhase("review");
  }, []);

  /** Advance in CAT: navigate within served list, or commit + pick next / stop. */
  const advanceCat = useCallback(async () => {
    if (!isCatMode) {
      setIndex((i) => Math.min(i + 1, questions.length - 1));
      return;
    }

    if (index < questions.length - 1) {
      setIndex((i) => i + 1);
      return;
    }

    const ans = answersRef.current[index] ?? defaultAnswer();
    if (!hasSelection(ans.selected)) return;

    const persistWithTimeout = Promise.race([
      persistAnswer(index, ans),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 12_000)),
    ]);
    await persistWithTimeout;
    const { state, committed } = commitCatThrough(
      index,
      catState,
      catCommittedCount,
      questions,
      answersRef.current
    );
    setCatCommittedCount(committed);
    setCatState(state);

    if (state.isComplete) {
      goToCatReview(state);
      return;
    }

    const used = new Set(questions.map((q) => q.id));
    const next = pickCatNext(state, catPool, used, Math.random, catFormatHint(catPool, questions));
    if (!next) {
      const exhausted: CatSessionState = {
        ...state,
        isComplete: true,
        stopReason: state.stopReason ?? "maximum"
};
      goToCatReview(exhausted);
      return;
    }

    setQuestions((prev) => [...prev, next]);
    setIndex((i) => i + 1);
  }, [
    isCatMode,
    index,
    questions,
    catState,
    catCommittedCount,
    catPool,
    commitCatThrough,
    persistAnswer,
    goToCatReview,
  ]);

  const openReviewPhase = useCallback(() => {
    if (isCatMode) {
      const { state, committed } = commitCatThrough(
        questions.length - 1,
        catState,
        catCommittedCount,
        questions,
        answers
      );
      setCatCommittedCount(committed);
      setCatState(state);
    }
    setHasEnteredReview(true);
    setPhase("review");
  }, [isCatMode, commitCatThrough, questions, catState, catCommittedCount, answers]);

  const toggleSelect = useCallback(
    (option: string) => {
      if (!current || submitting || timeUp) return;
      if (examMode && !examAnswerEditable(index, lockedThrough)) return;

      let nextSelected: string[];

      if (option === "__clear__") {
        nextSelected = [];
      } else if (current.type === "ordered_response") {
        const prev = currentAnswer.selected;
        nextSelected = prev.includes(option) ? prev : [...prev, option];
      } else if (current.type === "drag_drop") {
        const prev = currentAnswer.selected;
        if (option.startsWith("__unmatch__|||")) {
          const prompt = option.slice("__unmatch__|||".length);
          nextSelected = prev.filter((p) => !p.startsWith(`${prompt}|||`));
        } else {
          const [left] = option.split("|||");
          if (!left) {
            nextSelected = prev;
          } else {
            const without = prev.filter((p) => !p.startsWith(`${left}|||`));
            nextSelected = [...without, option];
          }
        }
      } else if (current.type === "short_answer") {
        nextSelected = [option];
      } else if (current.type === "select_all" || current.type === "highlight") {
        const prev = currentAnswer.selected;
        nextSelected = prev.includes(option)
          ? prev.filter((o) => o !== option)
          : [...prev, option];
      } else if (current.type === "matrix") {
        const prev = currentAnswer.selected;
        const multi = current.ngnPayload?.matrixMulti === true;
        if (prev.includes(option)) {
          nextSelected = prev.filter((o) => o !== option);
        } else if (multi) {
          nextSelected = [...prev, option];
        } else {
          const { row } = parseMatrixKey(option);
          const withoutRow = prev.filter((o) => parseMatrixKey(o).row !== row);
          nextSelected = [...withoutRow, option];
        }
      } else if (current.type === "bow_tie") {
        const layout = parseBowTieLayout(current);
        nextSelected = toggleBowTieSelection(currentAnswer.selected, option, layout);
      } else {
        nextSelected = [option];
      }

      if (hasSelection(nextSelected)) rememberAnsweredAt(index);
      const next = patchAnswerState(index, { ...currentAnswer, selected: nextSelected });
      void persistAnswer(index, next);
    },
    [
      current,
      currentAnswer,
      examMode,
      index,
      lockedThrough,
      patchAnswerState,
      persistAnswer,
      rememberAnsweredAt,
      submitting,
      timeUp,
    ]
  );

  const updateAnswer = useCallback(
    (patch: Partial<FullExamAnswerState>) => {
      const next = patchAnswerState(index, patch);
      if (patch.selected !== undefined && hasSelection(next.selected)) {
        rememberAnsweredAt(index);
      }
      if (
        patch.selected !== undefined ||
        patch.flagged !== undefined ||
        patch.notes !== undefined
      ) {
        void persistAnswer(index, next);
      }
    },
    [index, patchAnswerState, persistAnswer, rememberAnsweredAt]
  );

  const buildAnswerLog = useCallback((): ExamAnswerRecord[] => {
    let log: ExamAnswerRecord[] = [];
    const answerState = answersRef.current;
    for (let i = 0; i < questions.length; i++) {
      const st = answerState[i];
      if (!st || !hasSelection(st.selected)) continue;
      const q = questions[i];
      log = mergeExamAnswers(log, {
        questionIndex: i,
        questionId: q.bankItemId ?? q.id,
        selected: serializeExamSelection(q, st.selected),
        correct: serverCorrectRef.current[i] === true || isAnswerCorrect(q, st.selected),
        flagged: st.flagged,
        eliminated: st.eliminated,
        notes: st.notes,
        topicCategory: questionTopicFields(q).topicCategory,
        answeredAt: firstAnsweredAt.current[i] ?? new Date().toISOString()
});
    }
    return log;
  }, [questions]);

  const submitExam = useCallback(
    async (endedEarly = false) => {
      if (submitting) return;
      setSubmitting(true);
      setSubmitPhase("finalizing");
      setSubmitError(null);
      await new Promise((resolve) => setTimeout(resolve, 0));

      const currentState = answersRef.current[index];
      if (currentState && hasSelection(currentState.selected)) {
        await Promise.race([
          persistAnswer(index, currentState),
          new Promise((resolve) => setTimeout(resolve, 8_000)),
        ]);
      }
      const scored = questions;

      let finalCatState = catState;
      let finalCommitted = catCommittedCount;
      if (isCatMode || liveAdaptive) {
        const finalized = commitCatThrough(
          scored.length - 1,
          catState,
          catCommittedCount,
          scored,
          answersRef.current
        );
        finalCatState = finalized.state;
        finalCommitted = finalized.committed;
        setCatState(finalCatState);
        setCatCommittedCount(finalCommitted);
      }

      const log = buildAnswerLog();
      const totals = practiceResultsTotals({
        delivered: scored.length,
        answers: log,
        cat: isCatMode
});
      const correctCount = log.filter((row) => row.correct && row.selected?.trim()).length;
      const score = practiceScorePercent(correctCount, totals.denominator || totals.answered);
      const topicBreakdown = buildTopicBreakdown(scored, log, { examSlug });
      const pauseInProgress =
        pauseStarted.current != null
          ? Math.max(0, Math.floor((Date.now() - pauseStarted.current) / 1000))
          : 0;
      const timeUsedSec = fullExamTimeUsedSec({
        startedAt,
        nowMs: Date.now(),
        pausedSec: pauseAccumSec.current + pauseInProgress,
        fallbackSec: config.timed
          ? Math.max(0, config.timeLimitSec - remainingSec)
          : elapsedSec,
        openedAtMs: openedAtMs.current,
        answerTimes: log.map((answer) => answer.answeredAt)
});
      const markEndedEarly = fullExamSubmitEndedEarly({
        requestedEarly: endedEarly,
        servedCount: questions.length,
        answeredCount: log.length,
        plannedCount: config.questionCount,
        catNaturalStop: isCatMode && isNaturalCatStop(finalCatState.stopReason)
});

      if ((isCatMode || liveAdaptive) && endedEarly && finalCatState.stopReason !== "confidence" && finalCatState.stopReason !== "maximum") {
        finalCatState = { ...finalCatState, isComplete: true, stopReason: "time" };
      }

      const catOutcome: FullExamCatOutcome | undefined = isCatMode || liveAdaptive
        ? {
            ...finalCatState,
            practiceBand: catPracticeBand(finalCatState),
            ...(adaptiveProfile
              ? { profileId: adaptiveProfile.id, itemCount: finalCatState.questionNumber }
              : {}),
}
        : undefined;

      if (isCatMode && !catStoppedTracked.current) {
        catStoppedTracked.current = true;
        const reason = finalCatState.stopReason ?? (markEndedEarly ? "ended_early" : "submitted");
        analytics.ctaClicked(`nclex_cat_stopped_${reason}`, "full_exam_cat");
      }

      const completePayload = {
        complete: true as const,
        endedEarly: markEndedEarly,
        score,
        answers: log,
        weakAreas: topicBreakdown
          .filter((t) => t.pct < 70)
          .map((t) => ({ topic: t.topic, weight: t.total - t.correct })),
        analysis: {
          sessionConfig: config,
          timeUsedSec,
          clientOpenedAt: new Date(openedAtMs.current).toISOString(),
          topicBreakdown,
          questionIds: scored.map((q) => q.bankItemId ?? q.id),
          questionSnapshots: scored.map((q) => {
            const bowTie =
              q.type === "bow_tie" || q.ngnFormat === "bow_tie" ? parseBowTieLayout(q) : null;
            const ngnFormat =
              bowTie
                ? ("bow_tie" as const)
                : (q.ngnFormat ?? (q.type !== "multiple_choice" ? q.type : undefined));
            return {
              id: q.bankItemId ?? q.id,
              question: q.stem,
              ...(q.vignette?.trim() ? { vignette: q.vignette.trim() } : {}),
              options: q.options,
              correctAnswer: serializeCorrectAnswer(q),
              explanation: q.explanation,
              ...questionTopicFields(q),
              ...(ngnFormat ? { ngnFormat } : {}),
              ...(bowTie
                ? {
                    bowTie: {
                      condition: bowTie.condition,
                      conditionOptions: bowTie.conditionOptions,
                      actions: bowTie.actions,
                      monitors: bowTie.monitors
}
}
                : {}),
              ...(() => {
                const step =
                  q.caseStep ?? (q.ngnPayload as { stepIndex?: number } | undefined)?.stepIndex;
                return typeof step === "number" ? { caseStep: step } : {};
              })()
};
          }),
          endedEarly: markEndedEarly,
          summary: markEndedEarly
            ? "Session ended early. Your saved answers were scored."
            : isCatMode
              ? `Completed ${exam.name} practice CAT — ${catSessionStopSummary(finalCatState)}`
              : `Completed ${exam.name} simulation.`,
          ...(catOutcome ? { catOutcome } : {})
}
};

      try {
        setSubmitPhase("grading");
        await patchCompleteExamSession(sessionId, completePayload);
        window.location.assign(fullExamResultsHref(examSlug, sessionId));
      } catch (e) {
        setSubmitError(e instanceof Error ? e.message : "Could not submit exam");
        setSubmitting(false);
        setSubmitPhase("idle");
      }
    },
    [
      submitting,
      buildAnswerLog,
      persistAnswer,
      questions,
      config,
      remainingSec,
      elapsedSec,
      startedAt,
      sessionId,
      exam.name,
      examSlug,
      isCatMode,
      liveAdaptive,
      adaptiveProfile,
      catState,
      catCommittedCount,
      commitCatThrough,
      index,
    ]
  );

  const offerReviewSubmit = useMemo(() => {
    if (examMode) return false;
    if (questions.length === 0 || index < questions.length - 1) return false;
    let catStopsAfterCurrent = false;
    if (isCatMode && current && hasSelection(currentAnswer.selected)) {
      const scored = questions;
      const projected = commitCatThrough(
        index,
        catState,
        catCommittedCount,
        scored,
        answers
      );
      if (projected.state.isComplete) {
        catStopsAfterCurrent = true;
      } else {
        const used = new Set(questions.map((q) => q.id));
        catStopsAfterCurrent =
          pickCatNext(projected.state, catPool, used, () => 0, catFormatHint(catPool, questions)) ==
          null;
      }
    }
    return shouldOfferFullExamReviewSubmit({
      isCat: isCatMode,
      index,
      servedCount: questions.length,
      catAlreadyComplete: catState.isComplete,
      catStopsAfterCurrent
});
  }, [
    answers,
    catCommittedCount,
    catPool,
    catState,
    commitCatThrough,
    current,
    currentAnswer.selected,
    examMode,
    index,
    isCatMode,
    questions,
  ]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (submitting || !current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inControl = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON";
      if (examMode && e.key === "ArrowLeft") return;
      if (examMode && !inControl && (e.key === "ArrowRight" || e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        examNextRef.current();
        return;
      }
      if (e.key === "f" || e.key === "F") {
        updateAnswer({ flagged: !currentAnswer.flagged });
      }
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (offerReviewSubmit) {
          openReviewPhase();
          return;
        }
        if (isCatMode) {
          if (index < questions.length - 1) setIndex((i) => i + 1);
          else advanceCat();
        } else if (index < questions.length - 1) {
          setIndex((i) => i + 1);
        } else {
          openReviewPhase();
        }
      }
      if (e.key === "ArrowLeft" && index > 0) setIndex((i) => i - 1);
      if (e.key === "ArrowRight") {
        if (offerReviewSubmit) return;
        if (isCatMode) {
          if (index < questions.length - 1) setIndex((i) => i + 1);
          else advanceCat();
        } else if (index < questions.length - 1) {
          setIndex((i) => i + 1);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    current,
    currentAnswer.flagged,
    examMode,
    index,
    questions.length,
    submitting,
    updateAnswer,
    isCatMode,
    advanceCat,
    openReviewPhase,
    offerReviewSubmit,
  ]);

  useEffect(() => {
    if (!timeUp || submitting) return;
    const t = window.setTimeout(() => void submitExam(true), 4000);
    return () => window.clearTimeout(t);
  }, [timeUp, submitting, submitExam]);

  function confirmPause() {
    setPauseDialog(false);
    setPaused(true);
    pauseStarted.current = Date.now();
  }

  function resumeExam() {
    if (pauseStarted.current) {
      const pausedFor = Math.floor((Date.now() - pauseStarted.current) / 1000);
      pauseAccumSec.current += pausedFor;
      pauseStarted.current = null;
    }
    setPaused(false);
  }

  function goExamNext() {
    const ans = answersRef.current[index] ?? defaultAnswer();
    if (!hasSelection(ans.selected)) {
      setNextHint("Choose an answer to continue.");
      return;
    }
    setNextHint(null);
    if (!examAnswerEditable(index, lockedThrough)) return;
    if (advancing || submitting) return;
    setAdvancing(true);
    void (async () => {
    try {
    if (liveAdaptive && adaptiveProfile) {
      await persistAnswer(index, ans);
      const committed = commitCatThrough(
        index,
        catState,
        catCommittedCount,
        questions,
        answersRef.current
      );
      setCatCommittedCount(committed.committed);
      setCatState(committed.state);
      if (committed.state.isComplete) {
        setNextHint("Submitting your exam…");
        setSubmitting(true);
        void submitExam();
        return;
      }
      const used = new Set(questions.map((question) => question.id));
      const picked = pickFromExamPool(
        adaptiveProfile,
        committed.state,
        catPool,
        used,
        questions as CatPoolItem[]
      );
      if (!picked) {
        setNextHint("Submitting your exam…");
        setSubmitting(true);
        void submitExam();
        return;
      }
      setQuestions((prev) => [...prev, picked]);
      const advanced = lockAnswerOnNext(index, index + 2);
      if (advanced === "submit") {
        setNextHint("Submitting your exam…");
        setSubmitting(true);
        void submitExam();
        return;
      }
      setLockedThrough(advanced.lockedThrough);
      setIndex(advanced.index);
      const servedQuestionIds = [...questions, picked].map(
        (question) => question.bankItemId ?? question.id
      );
      await fetch(`/api/exam-sessions/${sessionId}/answer`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lockThrough: advanced.lockedThrough, servedQuestionIds }),
      });
      return;
    }
    let stop = false;
    if (isCatMode) {
      await persistAnswer(index, ans);
      const committed = commitCatThrough(
        index,
        catState,
        catCommittedCount,
        questions,
        answersRef.current
      );
      setCatCommittedCount(committed.committed);
      setCatState(committed.state);
      stop = committed.state.isComplete;
    } else {
      await persistAnswer(index, ans);
    }
    const next = lockAnswerOnNext(index, questions.length);
    if (stop || next === "submit") {
      setNextHint("Submitting your exam…");
      setSubmitting(true);
      void submitExam();
      return;
    }
    setLockedThrough(next.lockedThrough);
    setIndex(next.index);
    void fetch(`/api/exam-sessions/${sessionId}/answer`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lockThrough: next.lockedThrough })
});
    } finally {
      setAdvancing(false);
    }
    })();
  }
  examNextRef.current = goExamNext;

  if (loading) {
    return (
      <div className={feUi.pageBg}>
        <FloatingTimer
          totalSec={config.timeLimitSec}
          remainingSec={config.timeLimitSec}
          elapsedSec={0}
          timed={config.timed}
          paused={false}
          questionsCompleted={persistedAnsweredCount}
          questionsTotal={config.questionCount}
        />
        <div className="mx-auto max-w-2xl space-y-6 px-4 py-20 sm:px-6">
          <div className="space-y-3">
            <div className="h-3 w-28 animate-pulse rounded-full bg-black/[0.06]" />
            <div className="h-9 w-full max-w-lg animate-pulse rounded-[14px] bg-black/[0.06]" />
          </div>
          <div className={cn(feUi.questionPanel, "space-y-3")}>
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-[14px] bg-black/[0.04]" />
            ))}
          </div>
          <ExamLoadingProgress
            progress={loadProgress.progress}
            status={loadProgress.status}
            showBar={loadProgress.showBar}
          />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className={cn(feUi.pageBg, "flex items-center justify-center p-6")}>
        <div className={cn(feUi.panel, "max-w-md space-y-4 p-6 text-center")}>
          <p className="text-[15px] font-medium text-[var(--color-ink)]">{loadError}</p>
          {fieldId === "mpje" ? (
            <p className="text-[13px] text-[var(--color-ink-muted)]">
              Choose your MPJE state in Settings or the study hub, then start again.
            </p>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => {
                setLoadError(null);
                setLoadAttempt((n) => n + 1);
              }}
              className={feUi.footerBtnPrimary}
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => router.push(`/full-exam/${examSlug}`)}
              className={feUi.footerBtn}
            >
              Back to launcher
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!questions.length) {
    return (
      <div className={cn(feUi.pageBg, "flex items-center justify-center p-6")}>
        <p className="text-center text-[var(--color-ink-muted)]">
          No questions available yet. Sync the question bank and try again.
        </p>
      </div>
    );
  }

  const displayTotal = isCatMode
    ? CAT_MAX_QUESTIONS
    : liveAdaptive && adaptiveProfile
      ? adaptiveProfile.maxItems
      : questions.length;
  const progressPct = ((index + 1) / Math.max(1, displayTotal)) * 100;

  if (phase === "review") {
    const flaggedList = [...flaggedIndices].sort((a, b) => a - b);
    return (
      <div className={feUi.pageBg}>
        <header className={feUi.glassHeader}>
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <h1 className="text-[17px] font-semibold text-[var(--color-ink)]">Review before submit</h1>
              <p className="text-[13px] text-[var(--color-ink-muted)]">{exam.name}</p>
            </div>
            <FloatingTimer
              totalSec={config.timeLimitSec}
              remainingSec={remainingSec}
              elapsedSec={elapsedSec}
              timed={config.timed}
              paused={paused}
              questionsCompleted={displayAnsweredCount}
              questionsTotal={isCatMode ? CAT_MAX_QUESTIONS : questions.length}
            />
          </div>
        </header>

        <main className="mx-auto max-w-2xl space-y-5 px-4 py-6 pb-36 sm:px-6">
          {isCatMode ? (
            <p className="rounded-[14px] border border-teal-200/60 bg-teal-50/50 px-3 py-2 text-[12px] text-teal-950">
              {catSessionStopSummary(catState)} Review and submit when ready.
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <ReviewStatCard
              title={`Flagged (${flaggedList.length})`}
              emptyLabel="None flagged"
              indices={flaggedList}
              tone="amber"
              onSelect={(i) => {
                setIndex(i);
                setPhase("exam");
              }}
            />
            <ReviewStatCard
              title={`Unanswered (${unansweredIndices.length})`}
              emptyLabel="All answered"
              indices={unansweredIndices}
              tone="rose"
              onSelect={(i) => {
                setIndex(i);
                setPhase("exam");
              }}
            />
          </div>

          <div className={cn(feUi.insetGroup, "bg-white p-4")}>
            <p className="text-[13px] font-semibold text-[var(--color-ink)]">Question overview</p>
            <ol className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10">
              {questions.map((_, i) => {
                const answered = hasSelection(answers[i]?.selected ?? []);
                const flagged = Boolean(answers[i]?.flagged);
                return (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => {
                        setIndex(i);
                        setPhase("exam");
                      }}
                      className={cn(
                        feUi.qNavBtn,
                        flagged && "ring-2 ring-amber-400/80",
                        answered ? feUi.qNavAnswered : "bg-rose-50 text-rose-700 hover:bg-rose-100"
                      )}
                    >
                      {i + 1}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          {submitError ? (
            <p className="rounded-[14px] bg-rose-50 px-3 py-2 text-[13px] text-rose-700" role="alert">
              {submitError}
            </p>
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => setPhase("exam")} className={cn(feUi.footerBtn, "flex-1")}>
              Return to questions
            </button>
            <button
              type="button"
              disabled={submitting}
              aria-busy={submitting}
              onClick={() => void submitExam()}
              className={cn(feUi.footerBtnPrimary, "flex-1")}
            >
              {submitting
                ? `${submitPhase === "grading" ? "Scoring exam" : "Preparing submit"}… ${Math.round(scoreProgress.progress)}%`
                : "Submit exam"}
            </button>
          </div>
          {submitting ? (
            <ExamLoadingProgress
              progress={scoreProgress.progress}
              status={`${scoreProgress.status} ${Math.round(scoreProgress.progress)}% complete.`}
              showBar
              determinate
            />
          ) : null}
        </main>
      </div>
    );
  }

  return (
    <div className={feUi.pageBg}>
      <header className={feUi.glassHeader}>
        <div className="mx-auto flex max-w-[1400px] items-center gap-4 px-4 py-3 sm:px-6">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold text-[var(--color-ink)]">{exam.name}</p>
            {showStudyHints ? (
              <p className="truncate text-[12px] text-[var(--color-ink-muted)]">{encouragement}</p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="text-[13px] font-semibold tabular-nums text-[var(--color-ink)]">
              {index + 1}
              <span className="font-normal text-[var(--color-ink-muted)]">
                {" "}
                / {isCatMode ? nclexCatQuestionRange() : displayTotal}
              </span>
            </p>
            {panceBlockLabel(index, questions.length) ? (
              <p className="text-[11px] font-medium text-[var(--color-ink-muted)]">
                {panceBlockLabel(index, questions.length)}
              </p>
            ) : null}
            {showStudyHints && (current?.topicCategory || current?.subjectId) ? (
              <p className="max-w-[14rem] text-[11px] font-medium text-[var(--color-ink-muted)]">
                {studentFacingConceptLabel(current.topicCategory || current.subjectId || "") ?? "General"}
              </p>
            ) : null}
          </div>
          <div className="hidden w-24 sm:block sm:w-40">
            <Progress value={progressPct} className="h-1 rounded-full bg-black/[0.06]" />
          </div>
          <FloatingTimer
            totalSec={config.timeLimitSec}
            remainingSec={remainingSec}
            elapsedSec={elapsedSec}
            timed={config.timed}
            paused={paused}
            questionsCompleted={displayAnsweredCount}
            questionsTotal={displayTotal}
          />
        </div>
      </header>

      <div className="mx-auto flex max-w-[1400px] gap-0 lg:gap-6">
        <aside className={cn("hidden w-56 shrink-0 p-4 xl:w-64", examMode ? "" : "lg:block")}>
          <div className="sticky top-[calc(var(--nav-height)+1rem)] space-y-4">
            <ExamQuestionNav
              total={questions.length}
              currentIndex={index}
              answers={answers}
              onSelect={setIndex}
            />
            {isCatMode ? (
              <p className="px-1 text-[11px] leading-relaxed text-[var(--color-ink-muted)]">
                {nclexFullPracticeLengthLabel(true)} · Pause for breaks · practice only
              </p>
            ) : null}
            {flaggedIndices.length > 0 ? (
              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                  Flagged ({flaggedIndices.length})
                </p>
                <ul className="mt-2 space-y-1">
                  {flaggedIndices.map((i) => (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => setIndex(i)}
                        className="text-sm text-amber-900 hover:underline"
                      >
                        Q{i + 1}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-5 pb-36 sm:px-6 lg:pb-32">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-ink-muted)] lg:hidden">
            Question {index + 1}
            {isCatMode ? ` of ${nclexCatQuestionRange()}` : ` of ${displayTotal}`}
          </p>

          {isCatMode && !catTipDismissed ? (
            <div
              className="mb-3 flex items-start gap-2 rounded-xl border border-teal-200/60 bg-teal-50/60 px-3 py-2.5 text-[12px] leading-snug text-teal-950"
              role="status"
            >
              <p className="min-w-0 flex-1">{catInExamTip()}</p>
              <button
                type="button"
                onClick={() => setCatTipDismissed(true)}
                className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100/80"
              >
                Got it
              </button>
            </div>
          ) : null}

          <article key={current.id || `q-${index}`} className={feUi.questionPanel}>
            <QuestionRenderer
              question={current}
              selected={currentAnswer.selected}
              revealed={false}
              onToggle={toggleSelect}
              sequentialContext={examMode ? null : sequentialContext}
              examMode={examMode}
            />
          </article>
        </main>

        <aside
          className={cn(
            "shrink-0 border-l border-slate-200/80 bg-white transition-all",
            notesOpen ? "w-64 p-4 xl:w-72" : "hidden"
          )}
        >
          <div className="sticky top-24">
            <div className="mb-2 flex items-center justify-between">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <StickyNote className="h-3.5 w-3.5" /> Scratch pad
              </p>
              <button
                type="button"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 xl:hidden"
                onClick={() => setNotesOpen(false)}
                aria-label="Close notes"
              >
                <PanelRightClose className="h-4 w-4" />
              </button>
            </div>
            <textarea
              value={currentAnswer.notes}
              onChange={(e) => updateAnswer({ notes: e.target.value })}
              placeholder="Jot down calculations or key clues…"
              className="h-40 w-full resize-none rounded-[14px] border-0 bg-black/[0.03] p-3 text-[14px] text-[var(--color-ink)] outline-none focus:bg-white focus:shadow-[0_0_0_3px_rgba(79,70,229,0.18)]"
            />
          </div>
        </aside>
      </div>

      <footer className={feUi.glassFooter}>
        <div className="mx-auto max-w-[1400px] space-y-2.5 px-4 py-3 sm:px-6">
          {nextHint ? (
            <p className="text-center text-[13px] font-medium text-[var(--color-ink)]" role="status">
              {nextHint}
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            {examMode ? (
              <span className="text-[13px] text-[var(--color-ink-muted)]">Answers lock on Next</span>
            ) : (
              <button
                type="button"
                disabled={index === 0}
                onClick={() => setIndex((i) => i - 1)}
                className={feUi.footerBtn}
              >
                <ChevronLeft className="h-4 w-4" /> Previous
              </button>
            )}

            {examSlug === "naplex" || current?.type === "short_answer" ? (
              <button
                type="button"
                onClick={() => setCalculatorOpen((open) => !open)}
                className={feUi.footerBtn}
                aria-expanded={calculatorOpen}
              >
                Calculator
              </button>
            ) : null}

            {hasEnteredReview ? (
              <button type="button" onClick={() => setPhase("review")} className={feUi.footerBtn}>
                Review
              </button>
            ) : null}

            {offerReviewSubmit ? (
              <button
                type="button"
                data-testid="full-exam-review-submit"
                disabled={submitting}
                aria-busy={submitting}
                onClick={() => openReviewPhase()}
                className={feUi.footerBtnPrimary}
              >
                Review & submit
              </button>
            ) : (
              <button
                type="button"
                disabled={advancing || submitting}
                aria-busy={advancing || submitting}
                onClick={() => (examMode ? goExamNext() : isCatMode ? advanceCat() : setIndex((i) => i + 1))}
                className={cn(feUi.footerBtnDark, examMode && "min-h-12 flex-1 sm:flex-none")}
              >
                {advancing || submitting ? "Working…" : "Next"} <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {config.timed ? (
              <button
                type="button"
                onClick={() => (paused ? resumeExam() : setPauseDialog(true))}
                className={feUi.footerBtn}
              >
                {paused ? "Resume" : "Pause"}
              </button>
            ) : null}
            <ExamActionBar
              mode={hasEnteredReview ? "review" : "exam"}
              onEndExam={hasEnteredReview ? undefined : () => void submitExam(true)}
              onReturnToReview={hasEnteredReview ? () => setPhase("review") : undefined}
              returnLabel="Return to exam review"
            />
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className={feUi.footerBtn}
            >
              <AlertTriangle className="h-4 w-4" />
              Report an issue
            </button>
            <button
              type="button"
              onClick={() => updateAnswer({ flagged: !currentAnswer.flagged })}
              className={cn(
                feUi.footerBtn,
                currentAnswer.flagged && "border-amber-300/80 bg-amber-50 text-amber-900"
              )}
            >
              <Flag className={cn("h-4 w-4", currentAnswer.flagged && "fill-amber-500 text-amber-500")} />
              Flag
            </button>
            <button
              type="button"
              className={feUi.footerBtn}
              onClick={() => setNotesOpen((v) => !v)}
            >
              {notesOpen ? (
                <PanelRightClose className="h-4 w-4" />
              ) : (
                <PanelRightOpen className="h-4 w-4" />
              )}
              Notes
            </button>
          </div>
          {calculatorOpen ? (
            <div className="flex justify-end">
              <ExamCalculator />
            </div>
          ) : null}
        </div>
      </footer>

      <PauseExamDialog
        open={pauseDialog}
        onConfirm={confirmPause}
        onCancel={() => setPauseDialog(false)}
        catMode={isCatMode}
      />
      <TimeUpDialog open={timeUp && !submitting} onFinish={() => void submitExam(true)} />
      {breakMark != null ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-labelledby="exam-break-title">
          <div className="max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 id="exam-break-title" className="text-[20px] font-semibold text-[var(--color-ink)]">
              Scheduled break
            </h2>
            <p className="mt-2 text-[15px] leading-relaxed text-[var(--color-ink-muted)]">
              {examSlug === "pance"
                ? "This practice exam is 5 blocks of 60 questions. The clock is paused between blocks. Continue when you are ready. This is practice, not a licensure administration."
                : `You reached the ${naplexBreakLabel(breakMark)} in this 6-hour practice exam. The clock is paused. Continue when you are ready. This is practice, not a licensure administration.`}
            </p>
            <button
              type="button"
              className={cn(feUi.footerBtnPrimary, "mt-4")}
              onClick={() => {
                setBreakMark(null);
                resumeExam();
              }}
            >
              Continue exam
            </button>
          </div>
        </div>
      ) : null}

      {current ? (
        <ReportQuestionDialog
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          context={buildReportContext({
            fieldId,
            examSlug,
            sessionId,
            sessionMode: "full_exam",
            question: current,
            selectedAnswer: serializeExamSelection(current, currentAnswer.selected)
})}
        />
      ) : null}

      <p className="sr-only" aria-live="polite">
        {config.timed ? `Time remaining ${remainingSec} seconds` : `Elapsed ${elapsedSec} seconds`}
      </p>
    </div>
  );
}

function ExamQuestionNav({
  total,
  currentIndex,
  answers,
  onSelect
}: {
  total: number;
  currentIndex: number;
  answers: Record<number, FullExamAnswerState>;
  onSelect: (index: number) => void;
}) {
  return (
    <nav className={cn(feUi.insetGroup, "bg-white p-3 shadow-[var(--shadow-apple-sm)]")} aria-label="Question navigation">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
        Questions
      </p>
      <div className="mt-2 max-h-[min(24rem,50vh)] overflow-y-auto pr-1">
        <ol className="grid grid-cols-5 gap-1.5">
          {Array.from({ length: total }, (_, i) => {
            const st = answers[i];
            const answered = hasSelection(st?.selected ?? []);
            const flagged = Boolean(st?.flagged);
            const current = i === currentIndex;
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => onSelect(i)}
                  aria-current={current ? "step" : undefined}
                  aria-label={`Question ${i + 1}${answered ? ", answered" : ""}${flagged ? ", flagged" : ""}`}
                  className={cn(
                    feUi.qNavBtn,
                    current ? feUi.qNavCurrent : answered ? feUi.qNavAnswered : feUi.qNavEmpty
                  )}
                >
                  {i + 1}
                  {flagged ? (
                    <span
                      className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-400 ring-1 ring-white"
                      aria-hidden
                    />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}

function ReviewStatCard({
  title,
  emptyLabel,
  indices,
  tone,
  onSelect
}: {
  title: string;
  emptyLabel: string;
  indices: number[];
  tone: "amber" | "rose";
  onSelect: (index: number) => void;
}) {
  const toneClass =
    tone === "amber"
      ? "border-amber-200/70 bg-amber-50/50 text-amber-950"
      : "border-rose-200/70 bg-rose-50/50 text-rose-950";
  return (
    <div className={cn("rounded-[18px] border p-4", toneClass)}>
      <p className="text-[14px] font-semibold">{title}</p>
      {indices.length === 0 ? (
        <p className="mt-2 text-[13px] opacity-70">{emptyLabel}</p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {indices.map((i) => (
            <button
              key={i}
              type="button"
              className="rounded-full bg-white/90 px-3 py-1 text-[12px] font-semibold shadow-sm transition hover:bg-white"
              onClick={() => onSelect(i)}
            >
              Q{i + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

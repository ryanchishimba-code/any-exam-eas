"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { GeneratedExam } from "@/lib/ai";
import {
  advanceSession,
  createStudySession,
  flagUnansweredQuestion,
  getQuestionByIndex,
  isSessionComplete,
  recordSessionAnswer,
  recordSessionGrade,
  summarizeSession,
} from "@/lib/questions/session-engine";
import { fetchRevealedAnswer } from "@/lib/client/fetch-revealed-answer";
import { revealPublishedNgnItem } from "@/lib/client/reveal-nclex-all-ngn";
import { gradeWithheldNclexAllSession } from "@/lib/client/grade-nclex-all-session";
import { NgnAllQuestionsStep } from "./NgnAllQuestionsStep";
import {
  caseQuestionsForSet,
  encodeNgnStoredResponse,
  nclexAllNgnCommitKind,
  readNclexAllNgnSlot,
  sessionIncludesNclexAllNgn,
} from "@/lib/assessment/nclex-all-ngn-slot";
import type { NgnItem } from "@/lib/assessment/types";
import { applyRevealedAnswer } from "@/lib/questions/apply-revealed-answer";
import { serializeStudySelectedAnswer } from "@/lib/learning/attempt-selection";
import { isAnswerCorrect } from "@/lib/questions/prepare";
import { matrixAllRowsAnswered, requiredSelectionCount } from "@/lib/questions/required-selections";
import { getSequentialSetContext } from "@/lib/questions/sequential-sets";
import {
  bowTieSelectionValid,
  parseBowTieLayout,
  parseMatrixKey,
  toggleBowTieSelection,
} from "@/lib/questions/ngn-structures";
import { persistSessionLocally, pinStudySessionInUrl } from "@/lib/questions/storage";
import {
  persistCompletedStudySession,
  saveStudySessionRemote,
  type SessionPersistReceipt,
} from "@/lib/client/save-study-session";
import { useHoldPracticeSession } from "@/lib/client/practice-session-context";
import { EndActivityControl } from "./EndActivityControl";
import {
  TopicPracticeReturnCompletion,
  type TopicPracticeReturn,
} from "./TopicPracticeReturnBanner";
import { SessionCompletionCard, SessionPersistGate } from "./SessionCompletionCard";
import { TodaySetEndCard } from "@/components/dashboard/TodaySetEndCard";
import { CONVERSION_EVENTS, trackConversion } from "@/lib/analytics";
import { studentFacingConceptLabel } from "@/lib/learning/concept-labels";
import { isExamSlug } from "@/lib/edtech/exams";
import { browserStudyTimeZone, weakestTopicFromOutcomes } from "@/lib/learning/today-set";
import { buildSessionDomainBreakdown } from "@/lib/study/session-domain-breakdown";
import type { ActivitySessionSummary } from "@/lib/client/exam-session-summary";
import type {
  AdaptiveSessionMeta,
  ConfidenceLevel,
  RawQuestionInput,
  StudyMode,
  StudyQuestion,
  StudySessionState,
} from "@/lib/questions/types";
import { AdaptiveReasoningChip } from "./AdaptiveReasoningChip";
import { reviewIncorrectQuestionReason } from "@/lib/study/review-incorrect-queue-label";
import type { LearningInsight, RemediationRecommendation } from "@/lib/learning/types";
import { InsightPanel } from "./InsightPanel";
import { buildAiTutorRequest } from "./build-ai-tutor-request";
import { buildInsightPreview, insightWithoutRepeatedRationale } from "@/lib/learning/build-insight-preview";
import { AnswerFeedbackLabel } from "@/components/ui/StatusMessage";
import {
  ExplanationPanel,
  QuestionRenderer,
} from "./questions/QuestionRenderer";
import { formatHms } from "@/lib/full-exam/config";
import { examSlugFromFieldId } from "@/lib/edtech/exams";
import { StudyThisTopicButton } from "./StudyThisTopicButton";
import { MasteryMissAttachments } from "./MasteryMissAttachments";
import { MasteryDeepDiveBeats } from "./MasteryDeepDiveBeats";
import { resolveStudyLinksFromQuestion } from "@/lib/library/question-study-links";
import { Flag, AlertTriangle } from "lucide-react";
import { studyUi } from "@/lib/study/study-ui";
import {
  ReportQuestionDialog,
  buildReportContext,
} from "./ReportQuestionDialog";
import { normalizeFieldId } from "@/lib/subjects/field-ids";
import { naplexDomainByNumber } from "@/lib/pharmacy/naplex-outline-2025";
import type { MasteryItemTags } from "@/lib/engine/mastery/types";

function masteryTagsFromStudyQuestion(q: StudyQuestion): MasteryItemTags {
  const tags = q.tags ?? [];
  const naplexRaw = tags.find((t) => t.startsWith("naplexDomain:"))?.slice("naplexDomain:".length);
  const naplexNum = Number(naplexRaw);
  return {
    clientNeeds: tags.find((t) => t.startsWith("cn:"))?.slice(3),
    cjmmFunction: tags.find((t) => t.startsWith("cjmm:"))?.slice(5) as MasteryItemTags["cjmmFunction"],
    drugIds: tags.filter((t) => t.startsWith("drug:")).map((t) => t.slice(5)),
    anatomyId: tags.find((t) => t.startsWith("anatomy:"))?.slice(8),
    labFlags: tags.filter((t) => t.startsWith("lab:")).map((t) => t.slice(4)),
    calcFlags: tags.filter((t) => t.startsWith("calc:")).map((t) => t.slice(5)),
    naplexDomain:
      naplexNum >= 1 && naplexNum <= 5 ? (naplexNum as 1 | 2 | 3 | 4 | 5) : null,
    naplexSubtopic: tags
      .find((t) => t.startsWith("naplexSubtopic:"))
      ?.slice("naplexSubtopic:".length),
  };
}

type Props = {
  field: string;
  subjectId?: string;
  questions: RawQuestionInput[];
  sourceType: StudySessionState["sourceType"];
  sourceId?: string;
  title?: string;
  mode?: StudyMode;
  adaptiveMeta?: AdaptiveSessionMeta;
  /** Whole-exam countdown for board timed simulations (e.g. NAPLEX 6 hours). */
  timedSessionSeconds?: number;
  onComplete?: (summary: ReturnType<typeof summarizeSession>) => void;
  /** When set, show return-to-review-module actions after the last question. */
  returnTo?: TopicPracticeReturn;
  /** Review incorrect queue — a correct answer stays pending re-proof. */
  reviewQueue?: boolean;
  /** NGN or case deliberate practice. Persisted onto each saved attempt. */
  practiceFormat?: "ngn" | "case";
  /** Local copy restored after the student leaves and comes back. */
  resume?: { session: StudySessionState; questions: StudyQuestion[] } | null;
  /** Review sitting id minted with the due set, so sibling answers stay on that sitting. */
  sessionId?: string;
};

function liveQuestionTopic(question: {
  topicCategory?: string | null;
  subjectId?: string | null;
  blueprintTopic?: string | null;
}): string {
  const raw = question.topicCategory || question.blueprintTopic || question.subjectId || "";
  return studentFacingConceptLabel(raw) ?? "General";
}

export function StudySessionPlayer({
  field,
  subjectId,
  questions: rawQuestions,
  sourceType,
  sourceId,
  title,
  mode = "practice",
  adaptiveMeta,
  timedSessionSeconds,
  onComplete,
  returnTo,
  reviewQueue = false,
  practiceFormat,
  resume = null,
  sessionId,
}: Props) {
  useHoldPracticeSession();
  const initial = useMemo(() => {
    if (resume && resume.questions.length > 0) {
      return { session: resume.session, questions: resume.questions };
    }
    try {
      const created = createStudySession({
        questions: rawQuestions,
        field,
        subjectId,
        sourceType,
        sourceId,
        mode,
        sessionId,
        timedSecondsPerQuestion: mode === "timed" && !timedSessionSeconds ? 45 : undefined,
        timedSessionSeconds: mode === "timed" ? timedSessionSeconds : undefined,
      });
      if (adaptiveMeta) {
        created.session.adaptiveMeta = adaptiveMeta;
      }
      if (practiceFormat) {
        created.session.practiceFormat = practiceFormat;
      }
      return created;
    } catch (error) {
      console.error("[StudySessionPlayer] failed to create session", error);
      // Fall back to an empty session shell so the page error boundary is not triggered.
      const now = new Date().toISOString();
      return {
        session: {
          sessionId: sessionId?.trim() || `sess-fallback-${Date.now()}`,
          mode: mode ?? "practice",
          field,
          subjectId,
          sourceType,
          sourceId,
          order: [],
          currentIndex: 0,
          answers: {},
          startedAt: now,
          updatedAt: now,
          ...(practiceFormat ? { practiceFormat } : {}),
        } satisfies StudySessionState,
        questions: [] as StudyQuestion[],
      };
    }
  }, [rawQuestions, field, subjectId, sourceType, sourceId, mode, adaptiveMeta, timedSessionSeconds, practiceFormat, resume, sessionId]);

  const [sessionState, setSessionState] = useState<StudySessionState>(initial.session);
  const [questionList, setQuestionList] = useState<StudyQuestion[]>(initial.questions);

  useLayoutEffect(() => {
    if (questionList.length === 0) return;
    persistSessionLocally(sessionState, questionList);
    pinStudySessionInUrl(sessionState.sessionId);
  }, [sessionState, questionList]);
  const [scoreError, setScoreError] = useState<string | null>(null);

  const [selected, setSelected] = useState<string[]>([]);
  const [showConfidence, setShowConfidence] = useState(false);
  const [insight, setInsight] = useState<LearningInsight | null>(null);
  const [remediation, setRemediation] = useState<RemediationRecommendation[]>([]);
  const usesSessionTimer = Boolean(initial.session.timedSessionSeconds);
  const [timerSec, setTimerSec] = useState(
    initial.session.timedSessionSeconds ?? initial.session.timedSecondsPerQuestion ?? 0
  );
  const [timeUp, setTimeUp] = useState(false);
  const [inReview, setInReview] = useState(false);
  const [flaggedIds, setFlaggedIds] = useState<Set<string>>(() => new Set());
  const [reportOpen, setReportOpen] = useState(false);
  const [ngnResponses, setNgnResponses] = useState<Record<string, unknown>>({});
  const [revealedNgn, setRevealedNgn] = useState<Record<string, NgnItem>>({});
  const ngnResponsesRef = useRef(ngnResponses);
  ngnResponsesRef.current = ngnResponses;
  const startedAt = useRef<number>(Date.now());
  const progressSaved = useRef(false);
  const flushInflight = useRef<Promise<SessionPersistReceipt> | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SessionPersistReceipt | null>(null);
  const touchStart = useRef<number | null>(null);

  const current = getQuestionByIndex(questionList, sessionState, sessionState.currentIndex);
  const currentSlot = current ? readNclexAllNgnSlot(current) : null;
  const withholdReveal =
    sessionState.mode === "timed" &&
    usesSessionTimer &&
    sessionIncludesNclexAllNgn(questionList);
  const commitKind = nclexAllNgnCommitKind({ slot: currentSlot, withholdReveal });
  const answer = current ? sessionState.answers[current.id] : undefined;
  const sequentialContext = useMemo(
    () =>
      current
        ? getSequentialSetContext(current, questionList, sessionState.answers)
        : null,
    [current, questionList, sessionState.answers]
  );
  const summary = summarizeSession(sessionState, questionList);
  const complete = isSessionComplete(sessionState, questionList) || timeUp;
  const todayMeta = sessionState.adaptiveMeta?.todaySet ?? adaptiveMeta?.todaySet ?? null;
  const setFinished = isSessionComplete(sessionState, questionList);
  const todayWeakest = useMemo(() => {
    if (!todayMeta) return null;
    const rows = questionList.map((question) => {
      const topic = question.bankItemId ? todayMeta.topics[question.bankItemId] : undefined;
      const given = sessionState.answers[question.id];
      return {
        topicId: topic?.id ?? "general",
        topicLabel: topic?.label ?? "This topic",
        href: topic?.href,
        correct: given?.correct === true,
        answered: Boolean(given?.revealed),
      };
    });
    const weakest = weakestTopicFromOutcomes(rows);
    if (!weakest) return null;
    const href = rows.find((row) => row.topicId === weakest.topicId && row.href)?.href ?? null;
    return { label: weakest.topicLabel, href, topicId: weakest.topicId };
  }, [questionList, sessionState.answers, todayMeta]);
  const todayEndRecorded = useRef(false);
  useEffect(() => {
    if (!todayMeta || !setFinished || inReview || saveState !== "saved" || todayEndRecorded.current) {
      return;
    }
    todayEndRecorded.current = true;
    trackConversion(CONVERSION_EVENTS.TODAY_SET_COMPLETED, {
      exam_slug: todayMeta.examSlug,
      size: questionList.length,
      accuracy: summary.accuracy,
      correct: summary.correct,
      total: summary.total,
      weakest_topic: todayWeakest?.topicId,
    });
    if (!isExamSlug(todayMeta.examSlug)) return;
    void fetch("/api/me/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dailyHabit: {
          examSlug: todayMeta.examSlug,
          completedSet: true,
          timeZone: browserStudyTimeZone(),
        },
      }),
    }).catch(() => undefined);
  }, [inReview, questionList.length, saveState, setFinished, summary.accuracy, summary.correct, summary.total, todayMeta, todayWeakest?.topicId]);
  const examSlugForSession = examSlugFromFieldId(normalizeFieldId(field)) ?? "nclex";
  const domainBreakdown = useMemo(() => {
    if (examSlugForSession !== "usmle") return undefined;
    const answers = questionList.map((q) => sessionState.answers[q.id]);
    return buildSessionDomainBreakdown(questionList, answers);
  }, [examSlugForSession, questionList, sessionState.answers]);

  const aiTutorRequest = useMemo(() => {
    if (!current || !answer?.revealed) return null;
    return buildAiTutorRequest(field, current, answer.selected);
  }, [field, current, answer?.revealed, answer?.selected]);

  const displayInsight = useMemo(() => {
    if (!current || !answer?.revealed) return null;
    const preview = insight ?? buildInsightPreview(current, answer.correct === true, answer.selected);
    if (field !== "aanp-fnp") return preview;
    return insightWithoutRepeatedRationale(preview, current.explanation);
  }, [current, answer, insight, field]);

  const persist = useCallback(
    (s: StudySessionState) => {
      persistSessionLocally(s, questionList);
      void saveStudySessionRemote({
        session: s,
        questions: questionList,
        completed: isSessionComplete(s, questionList),
      }).catch(() => undefined);
    },
    [questionList]
  );

  const runFlush = useCallback(
    async (opts: { completed: boolean; endedEarly: boolean }): Promise<SessionPersistReceipt> => {
      if (flushInflight.current) return flushInflight.current;
      setSaveState("saving");
      setSaveError(null);
      let sessionForSave = sessionState;
      let questionsForSave = questionList;
      if (
        sessionState.mode === "timed" &&
        sessionState.timedSessionSeconds &&
        sessionIncludesNclexAllNgn(questionList)
      ) {
        const graded = await gradeWithheldNclexAllSession({
          session: sessionState,
          questions: questionList,
          responses: ngnResponsesRef.current,
          revealNgn: revealPublishedNgnItem,
          revealBank: fetchRevealedAnswer,
        });
        sessionForSave = graded.session;
        questionsForSave = graded.questions;
        setSessionState(graded.session);
        setQuestionList(graded.questions);
        if (Object.keys(graded.revealed).length > 0) {
          setRevealedNgn((currentRevealed) => ({ ...currentRevealed, ...graded.revealed }));
        }
      }
      const partial = summarizeSession(sessionForSave, questionsForSave);
      const work = persistCompletedStudySession({
        session: sessionForSave,
        questions: questionsForSave,
        completed: opts.completed,
        endedEarly: opts.endedEarly,
      })
        .then(async (saved) => {
          if (!progressSaved.current && sourceType === "exam" && sourceId) {
            const res = await fetch("/api/progress", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                entityType: "exam",
                entityId: sourceId,
                score: partial.accuracy,
                completed: opts.completed,
                metadata: {
                  correct: partial.correct,
                  total: partial.total,
                  answered: partial.answered,
                  endedEarly: opts.endedEarly,
                },
              }),
            });
            if (!res.ok) {
              throw new Error("Could not save exam progress.");
            }
          }
          if (!progressSaved.current) {
            progressSaved.current = true;
            onComplete?.(partial);
          }
          setReceipt(saved);
          setSaveState("saved");
          return saved;
        })
        .catch((error: unknown) => {
          const message =
            error instanceof Error
              ? error.message
              : "Could not save this session. Analytics will stay empty until it saves.";
          console.error("[session-persist] completion UI blocked; persistence failed", {
            sessionId: sessionState.sessionId,
            answered: partial.answered,
            error: message,
          });
          setSaveState("error");
          setSaveError(message);
          throw error instanceof Error ? error : new Error(message);
        })
        .finally(() => {
          flushInflight.current = null;
        });
      flushInflight.current = work;
      return work;
    },
    [onComplete, questionList, sessionState, sourceId, sourceType]
  );

  const exitSession = useCallback(async (): Promise<ActivitySessionSummary> => {
    persistSessionLocally(sessionState, questionList);
    const finished = isSessionComplete(sessionState, questionList);
    const saved = await runFlush({ completed: finished, endedEarly: !finished });
    const partial = summarizeSession(sessionState, questionList);

    return {
      title: title ?? `${field} practice`,
      activityType: sourceType === "exam" ? "exam" : "practice",
      mode: sessionState.mode,
      answered: partial.answered,
      total: partial.total,
      correct: partial.correct,
      accuracy: partial.accuracy,
      endedEarly: !finished,
      timed: sessionState.mode === "timed",
      attemptsSaved: saved.attemptsSaved,
      studyStreakDays: saved.studyStreakDays,
      weakTopicLabels: saved.weakTopics.map((topic) => topic.label),
      analyticsHref: saved.analyticsHref,
      reviewIncorrectHref: saved.reviewIncorrectHref,
    };
  }, [field, questionList, runFlush, sessionState, sourceType, title]);

  const submitAttempt = useCallback(
    async (
      q: StudyQuestion,
      correct: boolean,
      choices: string[],
      durationMs: number,
      confidence?: ConfidenceLevel
    ) => {
      const res = await fetch("/api/study/attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          correct,
          confidence,
          durationMs,
          selectedAnswer: serializeStudySelectedAnswer(q, choices),
          sessionId: sessionState.sessionId,
          studyMode: sessionState.mode,
          ...(sessionState.practiceFormat
            ? { practiceFormat: sessionState.practiceFormat }
            : {}),
          timeZone: browserStudyTimeZone(),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          insight?: LearningInsight;
          remediation?: RemediationRecommendation[];
          persisted?: boolean;
        };
        if (data.persisted === false) {
          console.error("[session-persist] per-question write was not stored", {
            sessionId: sessionState.sessionId,
            questionKey: q.bankItemId ?? q.id,
          });
        }
        if (data.insight) setInsight(data.insight);
        if (data.remediation) setRemediation(data.remediation);
      } else {
        console.error("[session-persist] per-question write failed", {
          sessionId: sessionState.sessionId,
          questionKey: q.bankItemId ?? q.id,
          status: res.status,
        });
      }
    },
    [sessionState.sessionId, sessionState.mode, sessionState.practiceFormat]
  );

  const revealAnswer = useCallback(
    async (choices: string[]) => {
      if (!current) return;
      const needsKey = !current.correctAnswers.some((answer) => answer.trim());
      let graded = current;
      if (needsKey) {
        const itemId = current.bankItemId || current.id;
        const revealed = await fetchRevealedAnswer({
          itemId,
          selected: choices,
          options: current.options,
        });
        if (!revealed) {
          setScoreError("Could not score this item. Try again.");
          return;
        }
        graded = applyRevealedAnswer(current, revealed.answer);
        setQuestionList((list) => list.map((question) => (question.id === graded.id ? graded : question)));
      }
      setScoreError(null);
      const durationMs = Date.now() - startedAt.current;
      const next = recordSessionAnswer(sessionState, graded, choices, { durationMs });
      setSessionState(next);
      persist(next);
      setInsight(null);
      setRemediation([]);

      const correct = isAnswerCorrect(graded, choices);
      // Persist even when the student skips the optional confidence rating.
      void submitAttempt(graded, correct, choices, durationMs);

      if (
        sessionState.mode === "practice" ||
        sessionState.mode === "adaptive" ||
        sessionState.mode === "weak_area" ||
        sessionState.mode === "review_incorrect" ||
        sessionState.mode === "tutor"
      ) {
        setShowConfidence(true);
        return;
      }

      if (sessionState.mode === "rapid") {
        setTimeout(() => {
          const advanced = advanceSession(next, 1);
          setSessionState(advanced);
          persist(advanced);
        }, 500);
      }
    },
    [current, sessionState, persist, submitAttempt]
  );

  useEffect(() => {
    if (!current || answer?.revealed) return;
    startedAt.current = Date.now();
    setSelected([]);
    setShowConfidence(false);
    setInsight(null);
    setRemediation([]);
    if (sessionState.mode === "timed" && !usesSessionTimer) {
      setTimerSec(sessionState.timedSecondsPerQuestion ?? 45);
    }
  }, [current, answer?.revealed, sessionState.mode, sessionState.timedSecondsPerQuestion, usesSessionTimer]);

  useEffect(() => {
    if (sessionState.mode !== "timed" || usesSessionTimer) return;
    if (!current || answer?.revealed) return;
    if (timerSec <= 0) {
      void revealAnswer(selected.length ? selected : []);
      return;
    }
    const t = setTimeout(() => setTimerSec((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [timerSec, sessionState.mode, current, answer?.revealed, selected, revealAnswer, usesSessionTimer]);

  useEffect(() => {
    if (sessionState.mode !== "timed" || !usesSessionTimer || timeUp) return;
    if (timerSec <= 0) {
      setTimeUp(true);
      return;
    }
    const t = setTimeout(() => setTimerSec((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [timerSec, sessionState.mode, usesSessionTimer, timeUp]);

  function startReview() {
    setInReview(true);
    const next = { ...sessionState, currentIndex: 0 };
    setSessionState(next);
    persist(next);
  }

  const goNextRef = useRef<(from?: StudySessionState) => void>(() => undefined);
  const revealNgnRef = useRef<() => void>(() => undefined);
  const goPrevRef = useRef<() => void>(() => undefined);
  const toggleSelectRef = useRef<(option: string) => void>(() => undefined);

  function withUnansweredFlag(base: StudySessionState): StudySessionState {
    if (!current || base.answers[current.id]?.revealed) return base;
    return flagUnansweredQuestion(base, current.id);
  }

  function goToIndex(index: number) {
    const base = withUnansweredFlag(sessionState);
    const nextIndex = Math.max(0, Math.min(base.order.length - 1, index));
    const next = { ...base, currentIndex: nextIndex, updatedAt: new Date().toISOString() };
    setSessionState(next);
    persist(next);
  }

  function goNext(from?: StudySessionState) {
    let base = from ?? sessionState;
    if (current && commitKind === "advance") {
      const response = currentSlot ? ngnResponsesRef.current[currentSlot.item.id] : undefined;
      const hasAnswer = currentSlot ? response != null : selected.length > 0;
      base = recordSessionGrade(base, current.id, {
        selected: currentSlot ? [encodeNgnStoredResponse(response ?? null)] : selected,
        correct: null,
        revealed: false,
        unanswered: !hasAnswer,
      });
      if (withholdReveal && sessionState.currentIndex >= questionList.length - 1) {
        setSessionState(base);
        setTimeUp(true);
        return;
      }
    } else {
      base = withUnansweredFlag(base);
    }
    const next = advanceSession(base, 1);
    setSessionState(next);
    persist(next);
  }

  function goPrev() {
    const next = advanceSession(sessionState, -1);
    setSessionState(next);
    persist(next);
  }

  function toggleSelect(option: string) {
    if (answer?.revealed || !current) return;
    if (option === "__clear__") {
      setSelected([]);
      return;
    }
    if (current.type === "ordered_response") {
      setSelected((prev) => (prev.includes(option) ? prev : [...prev, option]));
      return;
    }
    if (current.type === "drag_drop") {
      if (option.startsWith("__unmatch__|||")) {
        const prompt = option.slice("__unmatch__|||".length);
        setSelected((prev) => prev.filter((p) => !p.startsWith(`${prompt}|||`)));
        return;
      }
      setSelected((prev) => {
        const [left] = option.split("|||");
        if (!left) return prev;
        const without = prev.filter((p) => !p.startsWith(`${left}|||`));
        return [...without, option];
      });
      return;
    }
    if (current.type === "short_answer") {
      setSelected([option]);
      return;
    }
    if (current.type === "select_all" || current.type === "highlight") {
      setSelected((prev) =>
        prev.includes(option) ? prev.filter((o) => o !== option) : [...prev, option]
      );
      return;
    }
    if (current.type === "matrix") {
      const multi = current.ngnPayload?.matrixMulti === true;
      setSelected((prev) => {
        if (prev.includes(option)) return prev.filter((o) => o !== option);
        if (multi) return [...prev, option];
        const { row } = parseMatrixKey(option);
        const withoutRow = prev.filter((o) => parseMatrixKey(o).row !== row);
        return [...withoutRow, option];
      });
      return;
    }
    if (current.type === "bow_tie") {
      const layout = parseBowTieLayout(current);
      setSelected((prev) => toggleBowTieSelection(prev, option, layout));
      return;
    }
    setSelected([option]);
    if (sessionState.mode === "rapid") {
      void revealAnswer([option]);
    }
  }

  goNextRef.current = goNext;
  goPrevRef.current = goPrev;
  toggleSelectRef.current = toggleSelect;

  function canSubmitSelection(): boolean {
    if (!current || selected.length === 0) return false;
    const correctCount = requiredSelectionCount(current);
    if (current.type === "ordered_response") {
      return selected.length === correctCount;
    }
    if (current.type === "bow_tie") {
      const layout = parseBowTieLayout(current);
      return bowTieSelectionValid(selected, layout);
    }
    if (current.type === "matrix") {
      return matrixAllRowsAnswered(current, selected);
    }
    if (current.type === "drag_drop") {
      const prompts = (current.ngnPayload as { prompts?: string[] } | undefined)?.prompts;
      const need = prompts?.length ?? correctCount;
      return selected.length === need && need > 0;
    }
    if (current.type === "short_answer") {
      return selected.length > 0 && selected[0].trim().length > 0;
    }
    return true;
  }

  function onConfidence(level: ConfidenceLevel) {
    if (!current || !answer) return;
    const next = recordSessionAnswer(sessionState, current, answer.selected, {
      confidence: level,
      durationMs: answer.durationMs,
    });
    setSessionState(next);
    setShowConfidence(false);
    if (!readNclexAllNgnSlot(current)) {
      void submitAttempt(
        current,
        answer.correct === true,
        answer.selected,
        answer.durationMs ?? 0,
        level
      );
    }
    persist(next);
  }

  async function revealCurrentNgn() {
    if (!current || !currentSlot) return;
    setScoreError(null);
    const targets =
      currentSlot.role === "case" ? caseQuestionsForSet(questionList, currentSlot.setId) : [current];
    try {
      const graded = await gradeWithheldNclexAllSession({
        session: sessionState,
        questions: targets.length > 0 ? targets : [current],
        responses: ngnResponsesRef.current,
        revealNgn: revealPublishedNgnItem,
        revealBank: async () => null,
      });
      if (Object.keys(graded.revealed).length === 0) {
        setScoreError("Could not score this item. Try again.");
        return;
      }
      setRevealedNgn((currentRevealed) => ({ ...currentRevealed, ...graded.revealed }));
      setSessionState(graded.session);
      persist(graded.session);
      if (
        sessionState.mode === "practice" ||
        sessionState.mode === "adaptive" ||
        sessionState.mode === "weak_area" ||
        sessionState.mode === "review_incorrect" ||
        sessionState.mode === "tutor"
      ) {
        setShowConfidence(true);
      }
    } catch {
      setScoreError("Could not score this item. Try again.");
    }
  }
  revealNgnRef.current = () => {
    void revealCurrentNgn();
  };

  useEffect(() => {
    function isEditableTarget(target: EventTarget | null) {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.isContentEditable
      );
    }

    function onKey(e: KeyboardEvent) {
      if (isEditableTarget(e.target)) return;

      if (answer?.revealed) {
        const key = e.key.toLowerCase();
        if (key === "j" || key === "arrowright" || key === "l") {
          e.preventDefault();
          goNextRef.current();
        }
        if (key === "k" || key === "arrowleft" || key === "h") {
          e.preventDefault();
          goPrevRef.current();
        }
        return;
      }

      if (!current) return;
      const num = Number(e.key);
      const optionCount = current.options?.length ?? 0;
      if (num >= 1 && num <= optionCount) {
        toggleSelectRef.current(current.options[num - 1]);
      }
      if (e.key === "Enter" && (currentSlot || selected.length > 0)) {
        if (commitKind === "reveal-item" || commitKind === "reveal-case") {
          revealNgnRef.current();
        } else if (commitKind === "advance") {
          goNextRef.current();
        } else {
          void revealAnswer(selected);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answer?.revealed, commitKind, current, currentSlot, revealAnswer, selected, sessionState.currentIndex]);

  const runFlushRef = useRef(runFlush);
  runFlushRef.current = runFlush;

  useEffect(() => {
    if (!complete || inReview || progressSaved.current) return;
    const finished = isSessionComplete(sessionState, questionList);
    void runFlushRef.current({
      completed: finished,
      endedEarly: timeUp && !finished,
    }).catch(() => undefined);
  }, [complete, inReview, questionList, sessionState, timeUp]);

  const retrySave = useCallback(() => {
    const finished = isSessionComplete(sessionState, questionList);
    void runFlush({
      completed: finished,
      endedEarly: timeUp && !finished,
    }).catch(() => undefined);
  }, [questionList, runFlush, sessionState, timeUp]);

  if (!current) {
    if (questionList.length === 0) {
      return (
        <div className={`${studyUi.sessionShell} mt-8 space-y-4 p-6 text-center`}>
          <h2 className="text-lg font-semibold text-[var(--color-ink)]">Couldn’t start this session</h2>
          <p className="text-sm text-[var(--color-ink-muted)]">
            No usable questions loaded for this attempt. Go back and try again — if this keeps
            happening, pick a different topic or shorten the session.
          </p>
          <EndActivityControl
            kind={sourceType === "exam" || sessionState.mode === "timed" ? "exam" : "activity"}
            onConfirm={exitSession}
          />
        </div>
      );
    }
    if (saveState !== "saved") {
      return (
        <div className={`${studyUi.sessionShell} mt-8`}>
          <SessionPersistGate
            state={saveState === "error" ? "error" : "saving"}
            error={saveError}
            onRetry={retrySave}
          />
        </div>
      );
    }
    if (returnTo) {
      return (
        <TopicPracticeReturnCompletion
          returnTo={returnTo}
          summary={summary}
          onReview={startReview}
        />
      );
    }
    if (todayMeta && setFinished) {
      return (
        <div className={`${studyUi.sessionShell} mt-8`}>
          <TodaySetEndCard
            correct={summary.correct}
            total={summary.total}
            accuracy={summary.accuracy}
            weakest={todayWeakest}
            tomorrowCount={todayMeta.tomorrowCount}
            onReview={startReview}
          />
        </div>
      );
    }
    return (
      <SessionCompletionCard
        title={title ? `${title} complete` : "Session complete"}
        summary={summary}
        domainBreakdown={domainBreakdown}
        onReview={startReview}
        receipt={receipt ?? undefined}
      />
    );
  }

  const onLastQuestion = sessionState.currentIndex === questionList.length - 1;
  const showCompletion =
    complete && !inReview && onLastQuestion && Boolean(answer?.revealed);
  const showReturnActions = Boolean(returnTo && showCompletion);
  const showPostSession = (showCompletion || timeUp) && !inReview;

  const progressPct = ((sessionState.currentIndex + 1) / questionList.length) * 100;
  const unansweredIndexes = sessionState.order.flatMap((id, index) => {
    const row = sessionState.answers[id];
    return row?.unanswered && !row.revealed ? [index] : [];
  });
  const reviewMeta =
    adaptiveMeta?.openQueueTotal != null ? adaptiveMeta : (sessionState.adaptiveMeta ?? adaptiveMeta);
  const selectionReasoning = reviewIncorrectQuestionReason(
    reviewMeta?.questionReasoning,
    current,
    reviewMeta?.sessionRationale
  );
  const examSlug = examSlugFromFieldId(normalizeFieldId(field)) ?? "nclex";
  const studyLinks = resolveStudyLinksFromQuestion(examSlug, current);
  const masteryTags = masteryTagsFromStudyQuestion(current);
  const naplexDomainChip =
    examSlug === "naplex" && masteryTags.naplexDomain
      ? naplexDomainByNumber(masteryTags.naplexDomain)
      : null;
  const isFlagged = flaggedIds.has(String(current.id));
  const reportContext = buildReportContext({
    fieldId: normalizeFieldId(current.field ?? field),
    examSlug,
    subjectId,
    sessionId: sessionState.sessionId,
    sessionMode: sessionState.mode,
    question: current,
    selectedAnswer:
      answer?.selected?.length
        ? serializeStudySelectedAnswer(current, answer.selected)
        : undefined,
  });

  const toggleFlag = () => {
    const id = String(current.id);
    setFlaggedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div
      className={`${studyUi.sessionShell} ${showPostSession ? "mt-3 sm:mt-8" : "mt-8"}`}
      onTouchStart={(e) => {
        touchStart.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (touchStart.current == null) return;
        const dx = e.changedTouches[0].clientX - touchStart.current;
        if (dx < -60) goNext();
        if (dx > 60) goPrev();
        touchStart.current = null;
      }}
    >
      <div className={showPostSession ? "max-sm:hidden" : undefined}>
      <div className="flex items-center justify-end gap-2">
        {sessionState.mode === "timed" && !timeUp && (
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium tabular-nums text-amber-900">
            {usesSessionTimer ? formatHms(timerSec) : `${timerSec}s`}
          </span>
        )}
        <EndActivityControl
          kind={sourceType === "exam" || sessionState.mode === "timed" ? "exam" : "activity"}
          onConfirm={exitSession}
        />
      </div>

      {unansweredIndexes.length > 0 ? (
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-ink-muted)]" data-unanswered-count={unansweredIndexes.length}>
          <span className="font-semibold uppercase tracking-wide">Unanswered</span>
          {unansweredIndexes.map((index) => (
            <button
              key={index}
              type="button"
              onClick={() => goToIndex(index)}
              className={`rounded-full px-2 py-0.5 font-semibold ${
                index === sessionState.currentIndex
                  ? "bg-rose-100 text-rose-900"
                  : "bg-black/[0.05] text-[var(--color-ink)] hover:bg-black/[0.08]"
              }`}
              aria-current={index === sessionState.currentIndex ? "true" : undefined}
            >
              {index + 1}
            </button>
          ))}
        </p>
      ) : null}

      <p className="text-[13px] font-semibold text-[var(--color-ink)]">
        Question {sessionState.currentIndex + 1} of {questionList.length}
        {current ? ` · ${liveQuestionTopic(current)}` : ""}
      </p>

      <div className={studyUi.sessionProgress} role="progressbar" aria-valuenow={Math.round(progressPct)} aria-valuemin={0} aria-valuemax={100} aria-label="Session progress">
        <div
          className={studyUi.sessionProgressFill}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <article
        key={current.id}
        className={`${studyUi.sessionCard} space-y-4 p-4 sm:p-6 md:p-8`}
      >
          {(sessionState.mode === "adaptive" ||
            sessionState.mode === "weak_area" ||
            sessionState.mode === "review_incorrect" ||
            sessionState.adaptiveMeta) &&
            selectionReasoning && (
              <AdaptiveReasoningChip
                reasoning={selectionReasoning}
                sessionRationale={reviewMeta?.sessionRationale}
                questionIndex={sessionState.currentIndex}
                total={questionList.length}
                openTotal={
                  sessionState.mode === "review_incorrect" || reviewQueue
                    ? reviewMeta?.openQueueTotal
                    : undefined
                }
              />
            )}
          <div className="mb-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] px-3 py-1.5 text-xs font-semibold text-[var(--color-ink-muted)] transition hover:bg-black/[0.03]"
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
              Report an issue
            </button>
            <button
              type="button"
              onClick={toggleFlag}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                isFlagged
                  ? "border-amber-300 bg-amber-50 text-amber-900"
                  : "border-black/[0.08] text-[var(--color-ink-muted)] hover:bg-black/[0.03]"
              }`}
              aria-pressed={isFlagged}
            >
              <Flag className="h-3.5 w-3.5" aria-hidden />
              {isFlagged ? "Flagged" : "Flag for review"}
            </button>
          </div>
          {answer?.unanswered && !answer.revealed ? (
            <p className="mb-3" data-question-status="unanswered">
              <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-rose-800">
                Unanswered
              </span>
            </p>
          ) : null}
          {naplexDomainChip ? (
            <p className="mb-3">
              <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">
                Domain {naplexDomainChip.domain}: {naplexDomainChip.label}
              </span>
            </p>
          ) : null}
          {currentSlot ? (
            <NgnAllQuestionsStep
              slot={currentSlot}
              seed={`${sessionState.sessionId}:${current.id}`}
              responses={ngnResponses}
              revealedItem={revealedNgn[current.id] ?? null}
              revealed={!!answer?.revealed}
              hint={
                currentSlot.role === "case" && !answer?.revealed
                  ? withholdReveal
                    ? "Answers stay hidden until the timer ends."
                    : currentSlot.stepIndex < currentSlot.totalSteps
                      ? "Feedback for this case appears after the last question."
                      : null
                  : null
              }
              onResponsesChange={(next) => {
                ngnResponsesRef.current = next;
                setNgnResponses(next);
              }}
            />
          ) : (
          <QuestionRenderer
            question={current}
            selected={selected}
            revealed={!!answer?.revealed}
            onToggle={toggleSelect}
            sequentialContext={sequentialContext}
          />
          )}

          {scoreError && !answer?.revealed ? (
            <p className="mt-4 text-sm text-red-700" role="alert">
              {scoreError}
            </p>
          ) : null}

          {!answer?.revealed && sessionState.mode !== "rapid" && commitKind !== "advance" && (
            <button
              type="button"
              disabled={currentSlot ? false : !canSubmitSelection()}
              onClick={() =>
                void (commitKind === "qbi" ? revealAnswer(selected) : revealCurrentNgn())
              }
              className={`mt-8 w-full sm:w-auto sm:px-10 ${studyUi.sessionPrimaryBtn}`}
            >
              {current.type === "ordered_response" &&
              selected.length !== requiredSelectionCount(current)
                ? `Select ${requiredSelectionCount(current) - selected.length} more`
                : current.type === "bow_tie" && !canSubmitSelection()
                  ? "Complete bow-tie selections"
                  : current.type === "matrix" && !canSubmitSelection()
                    ? "Answer each row"
                    : "Check"}
            </button>
          )}

          {answer?.revealed && (
            <div className="mt-6 space-y-4">
              <p className="text-sm">
                <AnswerFeedbackLabel correct={answer.correct === true} />
              </p>

              {/* Keep Next above long rationale so movers don't scroll; readers continue below. */}
              {!showReturnActions && !showCompletion ? (
                <div className="space-y-3 rounded-xl border border-[var(--color-border)]/70 bg-[var(--color-surface)]/90 p-3 sm:p-4">
                  <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      onClick={goPrev}
                      disabled={sessionState.currentIndex === 0}
                      className={`w-full sm:w-auto ${studyUi.sessionGhostBtn}`}
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => goNext()}
                      className={`w-full sm:w-auto ${studyUi.sessionPrimaryBtn}`}
                    >
                      Next
                    </button>
                  </div>
                  {showConfidence ? (
                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-border)]/50 pt-3">
                      <span className="text-xs font-medium text-[var(--color-ink-muted)]">
                        Confidence
                      </span>
                      {([1, 2, 3, 4, 5] as ConfidenceLevel[]).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => onConfidence(n)}
                          className="h-8 w-8 rounded-full border text-sm hover:bg-black/[0.04]"
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              <StudyThisTopicButton
                links={studyLinks}
                examSlug={examSlug}
                fieldId={field}
                subjectId={current.subjectId}
                missed={answer.correct !== true}
                flagged={isFlagged}
                bankItemId={current.bankItemId}
                reviewQueue={reviewQueue}
              />
              {currentSlot ? null : (
                <>
              <MasteryMissAttachments
                missed={answer.correct !== true}
                examSlug={examSlug}
                tags={masteryTags}
              />
              <MasteryDeepDiveBeats
                question={current}
                missed={answer.correct !== true}
                examSlug={examSlug}
                calcFlags={masteryTags.calcFlags}
              />
              <ExplanationPanel
                key={current.id}
                question={current}
                field={field}
                incorrect={answer.correct !== true}
              />
              {displayInsight && (
                <InsightPanel
                  insight={displayInsight}
                  remediation={remediation}
                  correct={answer.correct === true}
                  aiTutor={aiTutorRequest}
                  autoFetchOnMiss={false}
                />
              )}
                </>
              )}
            </div>
          )}
      </article>
      </div>

      {showPostSession && saveState !== "saved" ? (
        <SessionPersistGate
          state={saveState === "error" ? "error" : "saving"}
          error={saveError}
          onRetry={retrySave}
        />
      ) : showReturnActions && returnTo && saveState === "saved" ? (
        <TopicPracticeReturnCompletion
          returnTo={returnTo}
          summary={summary}
          onReview={startReview}
        />
      ) : todayMeta && setFinished && !inReview && saveState === "saved" ? (
        <TodaySetEndCard
          correct={summary.correct}
          total={summary.total}
          accuracy={summary.accuracy}
          weakest={todayWeakest}
          tomorrowCount={todayMeta.tomorrowCount}
          onReview={startReview}
        />
      ) : (showCompletion || timeUp) && !inReview && saveState === "saved" ? (
        <SessionCompletionCard
          summary={summary}
          domainBreakdown={domainBreakdown}
          onReview={startReview}
          receipt={receipt ?? undefined}
        />
      ) : null}

      {/* Pre-reveal only: after Check, Next moves up next to feedback. */}
      {!answer?.revealed && !showReturnActions && !showCompletion ? (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <button
            type="button"
            onClick={goPrev}
            disabled={sessionState.currentIndex === 0}
            className={`w-full sm:w-auto ${studyUi.sessionGhostBtn}`}
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => goNext()}
            className={`w-full sm:w-auto ${studyUi.sessionPrimaryBtn}`}
          >
            Next
          </button>
        </div>
      ) : null}

      <ReportQuestionDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        context={reportContext}
      />
    </div>
  );
}

export function StudySessionFromExam(props: {
  exam: GeneratedExam;
  examId?: string;
  mode?: StudyMode;
}) {
  return (
    <StudySessionPlayer
      field={props.exam.field}
      questions={props.exam.questions.map((q) => ({ ...q, field: props.exam.field }))}
      sourceType="exam"
      sourceId={props.examId}
      title={props.exam.title}
      mode={props.mode}
    />
  );
}

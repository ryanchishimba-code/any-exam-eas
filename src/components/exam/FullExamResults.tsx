"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  RotateCcw,
  CheckCircle2,
  XCircle,
  BookOpen,
  LayoutGrid,
} from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { EXAM_CATALOG } from "@/lib/edtech/exams";
import { InlineBold } from "@/components/ngn/InlineBold";
import { formatAnswerDisplay, storedAnswerIncludesChoice } from "@/lib/full-exam/answer-serialize";
import { shouldUseNgnReviewDisplay } from "@/lib/full-exam/ngn-review-display";
import { NgnReviewAnswerList } from "@/components/exam/NgnReviewAnswerList";
import { practiceResultsTotals } from "@/lib/full-exam/administered-score";
import { formatExamDuration } from "@/lib/full-exam/config";
import { fullExamTreatsAsEndedEarly } from "@/lib/full-exam/results-title";
import { fullExamHref } from "@/lib/routes";
import { STUDY_HUB_PATH } from "@/lib/study-hub/config";
import type { ExamSlug } from "@/types/edtech";
import type { FullExamQuestion, FullExamResultsAnalysis } from "@/types/full-exam";
import type { ExamAnswerRecord } from "@/lib/exam-sessions/service";
import { feUi } from "@/lib/study/full-exam-ui";
import { cn } from "@/lib/utils";
import { FullExamPassPathPanel } from "@/components/exam/FullExamPassPathPanel";
import { PhoneFold } from "@/components/study/PhoneFold";
import { FullExamStudyLinks } from "@/components/exam/FullExamStudyLinks";
import { FullExamResultsInsights } from "@/components/exam/FullExamResultsInsights";
import { FullExamCatPracticeBand } from "@/components/exam/FullExamCatPracticeBand";
import { StudyThisTopicButton } from "@/components/study/StudyThisTopicButton";
import { QuestionRelatedLinks } from "@/components/study/questions/QuestionRelatedLinks";
import { RationaleDisclosureText } from "@/components/study/questions/CollapsibleRationale";
import { QuestionIssueFooter } from "@/components/study/QuestionIssueFooter";
import { buildReportContext } from "@/components/study/ReportQuestionDialog";
import { resolveQuestionStudyLinks } from "@/lib/library/question-study-links";
import { bowTieReviewColumns, type BowTieReviewChoice } from "@/lib/questions/bow-tie-review";
import { studentFacingStem } from "@/lib/questions/student-display-text";
import {
  buildClientNeedBreakdown,
  buildClinicalJudgmentBreakdown,
} from "@/lib/full-exam/exam-breakdown-tally";

type ReviewView = "summary" | "overview" | "question";

type Props = {
  examSlug: ExamSlug;
  sessionId: string;
  score: number;
  analysis: FullExamResultsAnalysis;
  answers: ExamAnswerRecord[];
  questions: FullExamQuestion[];
  initialReviewOpen?: boolean;
  /** Misses written into Review incorrect for this simulation. */
  missCount?: number;
  /** False for simulations finished before answers fed Review incorrect. */
  passPathPersisted?: boolean;
  reviewIncorrectHref?: string | null;
  proofHref?: string;
  /** Session status ended_early — student or timer stopped before submit. */
  endedEarly?: boolean;
};

function answerFor(answers: ExamAnswerRecord[], index: number) {
  return answers.find((a) => a.questionIndex === index);
}

function ReviewChoiceList({
  title,
  choices,
}: {
  title: string;
  choices: BowTieReviewChoice[];
}) {
  if (choices.length === 0) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{title}</p>
      <ul className="mt-2 space-y-2">
        {choices.map((choice) => (
          <li
            key={choice.text}
            className={cn(
              "rounded-lg border px-3 py-2 text-sm",
              choice.correct && "border-teal-300 bg-teal-50 text-teal-900",
              choice.selected && !choice.correct && "border-rose-300 bg-rose-50 text-rose-900",
              !choice.selected && !choice.correct && "border-slate-200 bg-slate-50/50 text-slate-700"
            )}
          >
            <InlineBold text={studentFacingStem(choice.text)} />
            {choice.selected ? " · Your answer" : ""}
            {choice.correct ? " · Correct" : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FullExamResults({
  examSlug,
  sessionId,
  score,
  analysis,
  answers,
  questions,
  initialReviewOpen = false,
  missCount = 0,
  passPathPersisted = false,
  reviewIncorrectHref = null,
  proofHref = "/dashboard",
  endedEarly = false,
}: Props) {
  const exam = EXAM_CATALOG[examSlug];
  const correct = answers.filter((a) => a.correct && a.selected?.trim()).length;
  const totals = practiceResultsTotals({
    delivered: questions.length,
    answers,
    cat: Boolean(analysis.catOutcome),
  });
  const scoreTotal = totals.answered > 0 ? totals.answered : questions.length;
  const sessionEndedEarly = fullExamTreatsAsEndedEarly({
    endedEarly,
    analysisEndedEarly: analysis.endedEarly === true,
    summary: analysis.summary,
    questionCount: questions.length,
    plannedQuestionCount: analysis.sessionConfig.questionCount,
    catStopReason: analysis.catOutcome?.stopReason,
    answers,
  });
  const [view, setView] = useState<ReviewView>(initialReviewOpen ? "question" : "summary");
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (initialReviewOpen && questions.length > 0) {
      setView("question");
      setIndex(0);
    }
  }, [initialReviewOpen, questions.length]);

  const current = questions[index];
  const currentAnswer = answerFor(answers, index);
  const bowTieColumns = current
    ? bowTieReviewColumns({
        question: current.question,
        options: current.options,
        correctAnswer: current.correctAnswer,
        selected: currentAnswer?.selected ?? "",
        ngnFormat: current.ngnFormat,
        bowTie: current.bowTie,
      })
    : null;
  const ngnStructuredReview =
    current &&
    shouldUseNgnReviewDisplay({
      ngnFormat: current.ngnFormat,
      optionsLength: current.options.length,
      selected: currentAnswer?.selected ?? "",
      correctAnswer: current.correctAnswer,
    });
  const isCorrect = currentAnswer?.correct ?? false;
  const clinicalText = current ? studentFacingStem(current.question) : undefined;
  const studyLinks = resolveQuestionStudyLinks(examSlug, {
    topicCategory: current?.topicCategory,
    stem: clinicalText,
    anatomyText: clinicalText,
  });

  const notesPreview = answers
    .filter((a) => a.notes?.trim())
    .map((a) => ({
      questionNumber: a.questionIndex + 1,
      text: a.notes!.trim(),
    }))
    .sort((a, b) => a.questionNumber - b.questionNumber);

  if (view === "question" && questions.length > 0 && current) {
    return (
      <div className="min-h-[70vh] pb-36">
        <header className="mb-6 space-y-1 border-b border-slate-200/80 pb-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
            Post-exam review · {exam.shortName}
          </p>
          <h1 className="text-xl font-semibold text-slate-900">
            Question {index + 1}{" "}
            <span className="font-normal text-slate-400">/ {questions.length}</span>
          </h1>
          <p className="text-sm text-slate-500">
            Score {score}% · {correct}/{scoreTotal} correct
          </p>
        </header>

        <article className={feUi.questionPanel}>
          <div className="mb-4 flex items-center gap-2">
            {isCorrect ? (
              <CheckCircle2 className="h-5 w-5 text-teal-600" aria-hidden />
            ) : (
              <XCircle className="h-5 w-5 text-rose-500" aria-hidden />
            )}
            <span
              className={cn(
                "text-sm font-semibold",
                isCorrect ? "text-teal-700" : "text-rose-700"
              )}
            >
              {isCorrect ? "Correct" : "Incorrect"}
              {currentAnswer?.flagged ? " · Flagged during exam" : ""}
            </span>
          </div>

          {(examSlug === "aanp-fnp" || examSlug === "pance") && current.vignette?.trim() ? (
            <p className="mb-4 whitespace-pre-wrap text-base leading-relaxed text-slate-700">
              {current.vignette.trim()}
            </p>
          ) : null}
          <p className="whitespace-pre-wrap text-base leading-relaxed text-slate-800">
            <InlineBold text={studentFacingStem(current.question)} />
          </p>

          {bowTieColumns && bowTieColumns.conditions.length > 0 ? (
            <div className="mt-6 space-y-3">
              <div className="grid gap-3 lg:grid-cols-3">
                <ReviewChoiceList title="Actions to take" choices={bowTieColumns.actions} />
                <ReviewChoiceList title="Condition" choices={bowTieColumns.conditions} />
                <ReviewChoiceList title="Parameters to monitor" choices={bowTieColumns.parameters} />
              </div>
              {bowTieColumns.actions.length === 0 &&
              bowTieColumns.parameters.length === 0 &&
              current.options.length > 0 ? (
                <ul className="space-y-2">
                  {current.options.map((opt) => {
                    const selected = storedAnswerIncludesChoice(currentAnswer?.selected ?? "", opt);
                    const correctOpt = storedAnswerIncludesChoice(current.correctAnswer, opt);
                    return (
                      <li
                        key={opt}
                        className={cn(
                          "rounded-xl border px-4 py-3 text-sm",
                          correctOpt && "border-teal-300 bg-teal-50 text-teal-900",
                          selected && !correctOpt && "border-rose-300 bg-rose-50 text-rose-900",
                          !selected && !correctOpt && "border-slate-200 bg-slate-50/50 text-slate-700"
                        )}
                      >
                        <InlineBold text={studentFacingStem(opt)} />
                        {selected ? " · Your answer" : ""}
                        {correctOpt ? " · Correct" : ""}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          ) : ngnStructuredReview ? (
            <NgnReviewAnswerList
              selected={currentAnswer?.selected ?? ""}
              correctAnswer={current.correctAnswer}
              ngnFormat={current.ngnFormat}
              optionsLength={current.options.length}
            />
          ) : current.options.length > 0 ? (
            <ul className="mt-6 space-y-2">
              {current.options.map((opt) => {
                const selected = storedAnswerIncludesChoice(currentAnswer?.selected ?? "", opt);
                const correctOpt = storedAnswerIncludesChoice(current.correctAnswer, opt);
                return (
                  <li
                    key={opt}
                    className={cn(
                      "rounded-xl border px-4 py-3 text-sm",
                      correctOpt && "border-teal-300 bg-teal-50 text-teal-900",
                      selected && !correctOpt && "border-rose-300 bg-rose-50 text-rose-900",
                      !selected && !correctOpt && "border-slate-200 bg-slate-50/50 text-slate-700"
                    )}
                  >
                    <InlineBold text={studentFacingStem(opt)} />
                    {selected ? " · Your answer" : ""}
                    {correctOpt ? " · Correct" : ""}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-6 space-y-2 text-sm">
              <p>
                <span className="font-semibold text-slate-600">Your answer: </span>
                <span className={isCorrect ? "text-teal-700" : "text-rose-700"}>
                  <InlineBold
                    text={formatAnswerDisplay(currentAnswer?.selected ?? "", current.ngnFormat)}
                  />
                </span>
              </p>
              <p>
                <span className="font-semibold text-slate-600">Correct: </span>
                <span className="text-teal-800">
                  <InlineBold text={formatAnswerDisplay(current.correctAnswer, current.ngnFormat)} />
                </span>
              </p>
            </div>
          )}

          <div className="mt-6 rounded-2xl border border-[var(--study-accent)]/20 bg-[var(--color-surface-elevated)] px-5 py-5 sm:px-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-ink-muted)]">
              Rationale
            </p>
            <div className="mt-3.5">
              <RationaleDisclosureText
                text={current.explanation}
                resetKey={current.id}
                examSlug={examSlug}
              />
            </div>
            <QuestionIssueFooter
              report={buildReportContext({
                fieldId: EXAM_CATALOG[examSlug].fieldId,
                examSlug,
                sessionId,
                sessionMode: "full_exam_review",
                question: {
                  id: current.id,
                  bankItemId: current.id,
                  stem: current.question,
                  options: current.options,
                  correctAnswers: [current.correctAnswer],
                },
              })}
            />
          </div>

          <div className="mt-4 space-y-3">
            <StudyThisTopicButton
              links={studyLinks}
              examSlug={examSlug}
              missed={!isCorrect}
              flagged={Boolean(currentAnswer?.flagged)}
            />
            <QuestionRelatedLinks
              question={{
                id: current.id,
                sourceIndex: index,
                type: "multiple_choice",
                stem: current.question,
                options: current.options,
                correctAnswers: [current.correctAnswer],
                explanation: current.explanation,
              }}
              examSlug={examSlug}
              links={studyLinks}
            />
          </div>
        </article>

        <ReviewFooter
          index={index}
          total={questions.length}
          onPrevious={() => setIndex((i) => Math.max(0, i - 1))}
          onNext={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
          onReturnToOverview={() => setView("overview")}
          onReturnToSummary={() => setView("summary")}
          studyHubHref={STUDY_HUB_PATH}
        />
      </div>
    );
  }

  if (view === "overview" && questions.length > 0) {
    return (
      <div className="min-h-[70vh] pb-36">
        <header className="mb-6 space-y-1 border-b border-slate-200/80 pb-4">
          <h1 className="text-xl font-semibold text-slate-900">Review overview</h1>
          <p className="text-sm text-slate-500">
            {correct}/{scoreTotal} correct
            {totals.unanswered > 0 ? ` · ${totals.unanswered} not answered` : ""}
          </p>
        </header>

        <ol className="grid grid-cols-5 gap-2 sm:grid-cols-8 md:grid-cols-10">
          {questions.map((_, i) => {
            const ans = answerFor(answers, i);
            const answered = Boolean(ans?.selected);
            const ok = ans?.correct ?? false;
            const flagged = ans?.flagged ?? false;
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => {
                    setIndex(i);
                    setView("question");
                  }}
                  className={cn(
                    "relative flex h-10 w-full items-center justify-center rounded-lg text-xs font-semibold tabular-nums transition",
                    flagged && "ring-2 ring-amber-400",
                    !answered && "bg-slate-100 text-slate-600 hover:bg-slate-200",
                    answered && ok && "bg-teal-50 text-teal-800 hover:bg-teal-100",
                    answered && !ok && "bg-rose-50 text-rose-800 hover:bg-rose-100"
                  )}
                >
                  {i + 1}
                </button>
              </li>
            );
          })}
        </ol>

        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setIndex(0);
              setView("question");
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95"
          >
            Start review
          </button>
          <button
            type="button"
            onClick={() => setView("summary")}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Back to score summary
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-8 sm:space-y-6">
      {analysis.catOutcome?.call ? (
        <FullExamCatPracticeBand
          catOutcome={analysis.catOutcome}
          action={
            missCount > 0 && reviewIncorrectHref
              ? { href: reviewIncorrectHref, label: "Review missed questions" }
              : { href: "/dashboard", label: "Back to today" }
          }
        />
      ) : (
        <FullExamPassPathPanel
          missCount={missCount}
          persisted={passPathPersisted}
          reviewHref={reviewIncorrectHref}
          proofHref={proofHref}
        />
      )}

      {questions.length > 0 ? (
        <div className={cn(feUi.panel, "p-5 sm:p-6")}>
          <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => {
                setIndex(0);
                setView("question");
              }}
              className={cn(
                analysis.catOutcome?.call ? feUi.footerBtn : feUi.footerBtnPrimary,
                "w-full justify-center px-6 py-3 sm:w-auto sm:min-w-[14rem]"
              )}
            >
              <BookOpen className="h-4 w-4" />
              Review explanations
            </button>
            <Link
              href={STUDY_HUB_PATH}
              className={cn(feUi.footerBtn, "w-full justify-center px-6 py-3 sm:w-auto sm:min-w-[14rem]")}
            >
              <LayoutGrid className="h-4 w-4" />
              Back to Study Hub
            </Link>
          </div>
        </div>
      ) : (
        <div className="flex justify-center">
          <Link href={STUDY_HUB_PATH} className={feUi.footerBtnPrimary}>
            <LayoutGrid className="h-4 w-4" />
            Back to Study Hub
          </Link>
        </div>
      )}

      <PhoneFold summary="Score breakdown">
      <div className="space-y-4 sm:space-y-6">
      <div className="grid gap-3 sm:grid-cols-1">
        <StatCard label="Time used" value={formatExamDuration(analysis.timeUsedSec)} icon={Clock} />
      </div>

      {notesPreview.length > 0 ? (
        <div className={cn(feUi.panel, "p-5 sm:p-6")}>
          <h2 className={feUi.sectionTitle}>Your scratch notes</h2>
          <ul className="mt-4 space-y-3">
            {notesPreview.slice(0, 8).map((note) => (
              <li key={note.questionNumber} className="rounded-xl bg-black/[0.03] px-4 py-3 text-sm">
                <span className="font-semibold text-[var(--color-ink-muted)]">
                  Question {note.questionNumber}
                </span>
                <p className="mt-1 whitespace-pre-wrap text-[var(--color-ink)]">{note.text}</p>
              </li>
            ))}
          </ul>
          {notesPreview.length > 8 ? (
            <p className="mt-3 text-[13px] text-[var(--color-ink-muted)]">
              View all notes while reviewing questions.
            </p>
          ) : null}
        </div>
      ) : null}

      {analysis.catOutcome && !analysis.catOutcome.call ? (
        <FullExamCatPracticeBand catOutcome={analysis.catOutcome} />
      ) : null}

      <FullExamResultsInsights
        examSlug={examSlug}
        score={score}
        analysis={analysis}
        answers={answers}
        endedEarly={sessionEndedEarly}
        onReviewMissed={
          questions.length > 0
            ? () => {
                const firstMissed = answers.findIndex((a) => !a.correct);
                setIndex(firstMissed >= 0 ? firstMissed : 0);
                setView("question");
              }
            : undefined
        }
      />

      {examSlug === "nclex" ? (
        <NclexExamBreakdown questions={questions} answers={answers} />
      ) : null}

      {analysis.topicBreakdown.length > 0 ? (
        <div className={cn(feUi.panel, "p-5 sm:p-6")}>
          <h2 className={feUi.sectionTitle}>
            {examSlug === "aanp-fnp"
              ? "Domain breakdown"
              : examSlug === "usmle"
                ? "Organ-system breakdown"
                : "Topic breakdown"}
          </h2>
          {examSlug === "usmle" ? (
            <p className="mt-1 text-[12px] text-[var(--color-ink-muted)]">
              In-app practice coverage by organ system — not a board score prediction.
            </p>
          ) : null}
          <div className="mt-4 space-y-4">
            {analysis.topicBreakdown
              .filter((t) => t.total > 0)
              .map((t) => (
              <div key={t.topic}>
                <div className="mb-1 flex justify-between text-[13px]">
                  <span className="font-medium text-[var(--color-ink)]">{t.topic}</span>
                  <span className="text-[var(--color-ink-muted)]">
                    {t.correct}/{t.total} ({t.pct}%)
                  </span>
                </div>
                <Progress value={t.pct} className="h-1.5 rounded-full bg-black/[0.06]" />
              </div>
            ))}
          </div>
          {analysis.topicBreakdown.reduce((sum, row) => sum + (row.unanswered ?? 0), 0) > 0 ? (
            <p className="mt-3 text-[12px] text-[var(--color-ink-muted)]">
              {analysis.topicBreakdown.reduce((sum, row) => sum + (row.unanswered ?? 0), 0)} not
              answered — percentages use answered items only.
            </p>
          ) : null}
        </div>
      ) : null}

      <FullExamStudyLinks
        examSlug={examSlug}
        topicBreakdown={analysis.topicBreakdown}
        practiceCount={analysis.catOutcome ? 25 : 10}
        autostartPractice={Boolean(analysis.catOutcome)}
      />
      </div>
      </PhoneFold>

      {questions.length > 0 ? (
        <div className="flex flex-wrap justify-center gap-2 border-t border-black/[0.06] pt-6">
          <button type="button" onClick={() => setView("overview")} className={feUi.footerBtn}>
            <LayoutGrid className="h-4 w-4" />
            Question overview
          </button>
          <Link href={fullExamHref(examSlug)} className={feUi.footerBtn}>
            <RotateCcw className="h-4 w-4" /> New simulation
          </Link>
        </div>
      ) : (
        <div className="flex flex-wrap justify-center gap-2">
          <Link href={fullExamHref(examSlug)} className={feUi.footerBtn}>
            <RotateCcw className="h-4 w-4" /> New simulation
          </Link>
        </div>
      )}

      <p className="text-center text-[11px] text-[var(--color-ink-muted)]">
        Session {sessionId.slice(0, 8)}…
      </p>
    </div>
  );
}

function ReviewFooter({
  index,
  total,
  onPrevious,
  onNext,
  onReturnToOverview,
  onReturnToSummary,
  studyHubHref,
}: {
  index: number;
  total: number;
  onPrevious: () => void;
  onNext: () => void;
  onReturnToOverview: () => void;
  onReturnToSummary: () => void;
  studyHubHref: string;
}) {
  return (
    <footer className={feUi.glassFooter}>
      <div className="mx-auto max-w-3xl space-y-2 px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <button type="button" disabled={index === 0} onClick={onPrevious} className={feUi.footerBtn}>
            <ChevronLeft className="h-4 w-4" /> Previous
          </button>
          <button type="button" onClick={onReturnToOverview} className={feUi.footerBtn}>
            <LayoutGrid className="h-4 w-4" /> Overview
          </button>
          <button type="button" onClick={onReturnToSummary} className={feUi.footerBtn}>
            Summary
          </button>
          <button
            type="button"
            disabled={index + 1 >= total}
            onClick={onNext}
            className={feUi.footerBtnDark}
          >
            Next <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="flex justify-center">
          <Link href={studyHubHref} className={feUi.footerBtn}>
            <LayoutGrid className="h-4 w-4" /> Study Hub
          </Link>
        </div>
      </div>
    </footer>
  );
}

function NclexExamBreakdown({
  questions,
  answers,
}: {
  questions: FullExamQuestion[];
  answers: ExamAnswerRecord[];
}) {
  const steps = buildClinicalJudgmentBreakdown(questions, answers);
  const needs = buildClientNeedBreakdown(questions, answers);
  if (steps.length === 0 && needs.length === 0) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <BreakdownCard title="Clinical judgment" rows={steps} />
      <BreakdownCard title="Client needs" rows={needs} />
    </div>
  );
}

function BreakdownCard({
  title,
  rows,
}: {
  title: string;
  rows: Array<{ label: string; correct: number; total: number; pct: number }>;
}) {
  if (rows.length === 0) return null;
  return (
    <div className={cn(feUi.panel, "p-5 sm:p-6")}>
      <h2 className={feUi.sectionTitle}>{title}</h2>
      <ul className="mt-4 space-y-3">
        {rows.map((row) => (
          <li key={row.label}>
            <div className="mb-1 flex justify-between text-[13px]">
              <span className="font-medium text-[var(--color-ink)]">{row.label}</span>
              <span className="text-[var(--color-ink-muted)]">
                {row.correct}/{row.total} ({row.pct}%)
              </span>
            </div>
            <Progress value={row.pct} className="h-1.5" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function StatCard({
  label,
  value,
  valueClass,
  icon: Icon,
}: {
  label: string;
  value: string;
  valueClass?: string;
  icon?: typeof Clock;
}) {
  return (
    <div className={cn(feUi.panel, "p-4 text-center")}>
      {Icon ? <Icon className="mx-auto mb-2 h-5 w-5 text-[var(--color-ink-muted)]" /> : null}
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
        {label}
      </p>
      <p className={cn("mt-1 text-2xl font-bold tabular-nums", valueClass ?? "text-[var(--color-ink)]")}>
        {value}
      </p>
    </div>
  );
}

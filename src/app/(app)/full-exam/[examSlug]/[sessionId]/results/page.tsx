import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getCachedSession } from "@/lib/auth/session";
import { ExamResultsScoreHeader } from "@/components/exam/ExamResultsScoreHeader";
import { FullExamResults } from "@/components/exam/FullExamResults";
import { SocialShareBar } from "@/components/social/SocialShareBar";
import { Skeleton } from "@/components/ui/skeleton";
import { contentWidth } from "@/lib/layout/shell-ui";
import { EXAM_CATALOG, isExamSlug } from "@/lib/edtech/exams";
import { getExamSession } from "@/lib/exam-sessions/service";
import {
  countFullExamMisses,
  draftsFromFullExamAnswers,
  examPassPathPersisted,
} from "@/lib/learning/full-exam-pass-path";
import { reviewIncorrectHref } from "@/lib/learning/remediation-loop";
import { requirePremiumPage } from "@/lib/require-premium-page";
import { ROUTES } from "@/lib/routes";
import type { ExamSlug } from "@/types/edtech";
import {
  administeredReviewLength,
  practiceResultsTotals,
  practiceScorePercent,
} from "@/lib/full-exam/administered-score";
import { fullExamTimeUsedSec } from "@/lib/full-exam/time-used";
import { buildTopicBreakdown } from "@/lib/full-exam/topic-breakdown";
import { practiceFieldIdForExamSession } from "@/lib/full-exam/practice-field-id";
import { fullExamTreatsAsEndedEarly } from "@/lib/full-exam/results-title";
import type { FullExamQuestion, FullExamResultsAnalysis } from "@/types/full-exam";
import type { ExamAnswerRecord } from "@/lib/exam-sessions/service";

export const maxDuration = 60;
export const dynamic = "force-dynamic";
export const revalidate = 0;

function ResultsSkeleton() {
  return (
    <div className={`mx-auto ${contentWidth.content} space-y-4 px-4 py-8 sm:px-6`}>
      <Skeleton className="h-32 w-full rounded-2xl" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </div>
  );
}

async function FullExamResultsContent({
  examSlug,
  sessionId,
  userId,
  reviewOpen,
}: {
  examSlug: ExamSlug;
  sessionId: string;
  userId: string;
  reviewOpen: boolean;
}) {
  const examSession = await getExamSession(sessionId, userId);
  if (!examSession) notFound();

  if (examSession.status === "in_progress") {
    redirect(`/full-exam/${examSlug}/${sessionId}`);
  }

  const analysis = examSession.analysis as FullExamResultsAnalysis | null;
  if (!analysis?.sessionConfig) notFound();

  const answers = (Array.isArray(examSession.answers)
    ? examSession.answers
    : []) as ExamAnswerRecord[];

  const storedQuestions: FullExamQuestion[] =
    analysis.questionSnapshots?.length > 0
      ? analysis.questionSnapshots
      : answers.map((a, i) => ({
          id: a.questionId ?? `q-${i}`,
          question: `Question ${i + 1}`,
          options: [a.selected],
          correctAnswer: a.selected,
          explanation: "Rationale unavailable for this session.",
          topicCategory: a.topicCategory,
        }));

  const reviewLength = administeredReviewLength({
    cat: Boolean(analysis.catOutcome),
    answeredCount: analysis.answeredCount,
    snapshotCount: storedQuestions.length,
    answers,
  });
  const questions = storedQuestions.slice(0, reviewLength > 0 ? reviewLength : storedQuestions.length);
  const reviewAnswers = answers.filter(
    (answer) => typeof answer.questionIndex === "number" && answer.questionIndex < questions.length
  );

  const exam = EXAM_CATALOG[examSlug];
  const fieldId = practiceFieldIdForExamSession(examSession, examSlug);
  const correct = reviewAnswers.filter((a) => a.correct && a.selected?.trim()).length;
  const totals = practiceResultsTotals({
    delivered: questions.length,
    answers: reviewAnswers,
    cat: Boolean(analysis.catOutcome),
  });
  const displayScore =
    totals.denominator > 0
      ? practiceScorePercent(correct, totals.denominator)
      : (examSession.score ?? 0);
  const openedAtMs = analysis.clientOpenedAt ? Date.parse(analysis.clientOpenedAt) : Number.NaN;
  const timeUsedSec = fullExamTimeUsedSec({
    startedAt: examSession.startedAt,
    nowMs: examSession.completedAt ? new Date(examSession.completedAt).getTime() : Date.now(),
    fallbackSec: analysis.timeUsedSec,
    openedAtMs: Number.isFinite(openedAtMs) ? openedAtMs : undefined,
    answerTimes: answers.map((answer) => answer.answeredAt),
  });
  const analysisForResults: FullExamResultsAnalysis = {
    ...analysis,
    timeUsedSec,
    topicBreakdown: buildTopicBreakdown(questions, reviewAnswers, { examSlug }),
  };
  const treatsAsEndedEarly = fullExamTreatsAsEndedEarly({
    endedEarly: examSession.status === "ended_early",
    analysisEndedEarly: analysis.endedEarly === true,
    summary: analysis.summary,
    questionCount: questions.length,
    plannedQuestionCount: analysis.sessionConfig.questionCount,
    catStopReason: analysis.catOutcome?.stopReason,
    answers: reviewAnswers,
  });
  const passPathPersisted = examPassPathPersisted(analysis);
  const fromAnswers = reviewAnswers.filter((answer) => answer.correct === false).length;
  const fromPass = passPathPersisted
    ? countFullExamMisses(
        draftsFromFullExamAnswers({
          answers: reviewAnswers,
          snapshots: questions,
        })
      )
    : 0;
  const missCount = Math.max(fromPass, fromAnswers);

  return (
    <>
      <ExamResultsScoreHeader
        examName={exam.name}
        examShortName={exam.shortName}
        score={displayScore}
        correct={correct}
        questionCount={totals.answered > 0 ? totals.answered : totals.denominator}
        deliveredCount={totals.delivered > 0 ? totals.delivered : questions.length}
        summary={analysis.summary}
        endedEarly={examSession.status === "ended_early"}
        analysisEndedEarly={analysis.endedEarly === true}
        answeredCount={analysis.answeredCount}
        plannedQuestionCount={analysis.sessionConfig.questionCount}
        catStopReason={analysis.catOutcome?.stopReason}
        hidePercent={Boolean(analysis.catOutcome?.call)}
        answers={reviewAnswers}
      />
      <FullExamResults
        examSlug={examSlug}
        sessionId={sessionId}
        score={displayScore}
        analysis={analysisForResults}
        answers={reviewAnswers}
        questions={questions}
        initialReviewOpen={reviewOpen}
        missCount={missCount}
        passPathPersisted={passPathPersisted}
        reviewIncorrectHref={
          missCount === 0 ? null : reviewIncorrectHref(fieldId, null, missCount, sessionId)
        }
        proofHref={ROUTES.dashboard}
        endedEarly={treatsAsEndedEarly}
      />

      <div className="mt-6 flex justify-center">
        <SocialShareBar
          entityType="result"
          entityId={sessionId}
          text={
            analysis.catOutcome?.call
              ? `I finished a ${exam.shortName} practice exam on AnyExamEasy.`
              : `I scored ${displayScore}% on my ${examSlug.toUpperCase()} mock exam with AnyExamEasy! 🎓`
          }
          url="https://www.anyexameasy.com"
        />
      </div>
    </>
  );
}

export default async function FullExamResultsPage({
  params,
  searchParams,
}: {
  params: Promise<{ examSlug: string; sessionId: string }>;
  searchParams: Promise<{ review?: string }>;
}) {
  const { examSlug, sessionId } = await params;
  const sp = await searchParams;
  if (!isExamSlug(examSlug)) notFound();

  const session = await getCachedSession();
  if (!session?.user?.id) {
    redirect(`/auth/login?callbackUrl=/full-exam/${examSlug}/${sessionId}/results`);
  }

  await requirePremiumPage(`/full-exam/${examSlug}/${sessionId}/results`);

  return (
    <div className="bg-[var(--color-bg)]">
      <div className={`mx-auto ${contentWidth.content} px-4 pb-8 sm:px-6`}>
        <Suspense fallback={<ResultsSkeleton />}>
          <FullExamResultsContent
            examSlug={examSlug as ExamSlug}
            sessionId={sessionId}
            userId={session.user.id}
            reviewOpen={sp.review === "1"}
          />
        </Suspense>
      </div>
    </div>
  );
}

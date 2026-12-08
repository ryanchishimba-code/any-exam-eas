import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { NclexStickyTrialBar } from "@/components/marketing/board-landing/NclexStickyTrialBar";
import { dailyTrialHref } from "@/lib/marketing/daily-trial";
import { QotdPractice } from "@/components/marketing/QotdPractice";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import {
  getQotdForExam,
  isQotdExamSlug,
  parseQotdDate,
  qotdAbsoluteUrl,
  qotdPath,
  todayIsoCentral,
  toPublicQotd,
} from "@/lib/demo/qotd";
import { qotdPracticePath, qotdStudyGuidePath } from "@/lib/demo/qotd-public";
import { EXAM_CATALOG, EXAM_SLUGS } from "@/lib/edtech/exams";
import { qotdDatedTitle, qotdMetaDescription, qotdTitleDate } from "@/lib/demo/qotd-titles";
import { getSiteUrl } from "@/lib/seo";
import { publicLearningResourceJsonLd, publicWebPageJsonLd } from "@/lib/seo/public-schema";

type Props = { params: Promise<{ exam: string; date: string }> };

/**
 * A dated URL is that America/Chicago calendar day. Today’s six share links
 * are prerendered; any other past or current date is cached for a day after
 * the first request.
 *
 * Invalid and future dates call notFound(). connection() used to skip caching
 * that 404 so tomorrow’s URL would not stay not-found after Chicago midnight,
 * but on this ISR route it throws DYNAMIC_SERVER_USAGE and the response is
 * HTTP 500. A future date can stay 404 until this revalidate window ends.
 */
export const revalidate = 86400;
export const dynamicParams = true;

export function generateStaticParams() {
  const today = todayIsoCentral();
  return EXAM_SLUGS.map((exam) => ({ exam, date: today }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { exam, date } = await params;
  if (!isQotdExamSlug(exam) || !parseQotdDate(date)) {
    return {};
  }
  const item = getQotdForExam(exam, date);
  if (!item) {
    return {};
  }
  const name = EXAM_CATALOG[exam].shortName;
  const canonical = qotdAbsoluteUrl(exam, date);
  const description = qotdMetaDescription(name, item.stem);
  const ogImageUrl = `${getSiteUrl()}${qotdPath(exam, date)}/opengraph-image`;

  const title = qotdDatedTitle(name, date);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: "website",
      images: [{ url: ogImageUrl, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function DailyExamDatedPage({ params }: Props) {
  const { exam, date } = await params;
  if (!isQotdExamSlug(exam) || !parseQotdDate(date)) {
    notFound();
  }

  const item = getQotdForExam(exam, date);
  if (!item) {
    notFound();
  }
  const name = EXAM_CATALOG[exam].shortName;
  const absoluteShareUrl = qotdAbsoluteUrl(exam, date);
  const path = qotdPath(exam, date);
  const title = qotdDatedTitle(name, date);
  const description = qotdMetaDescription(name, item.stem);
  const practicePath = qotdPracticePath(exam);
  const guidePath = qotdStudyGuidePath(exam);

  return (
    <div className="aee-qotd-page" data-signup-exam={exam}>
      <JsonLdScript
        data={publicWebPageJsonLd({
          name: title,
          description,
          path,
          crumbs: [
            { name: "Daily", path: "/daily" },
            { name: `${name} question of the day`, path: qotdPath(exam) },
            { name: qotdTitleDate(date), path },
          ],
        })}
      />
      <JsonLdScript
        data={publicLearningResourceJsonLd({
          name: title,
          description,
          path,
          learningResourceType: "Practice problem",
        })}
      />
      <div className="aee-qotd-page__inner">
        <p className="mb-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          <Link href={qotdPath(exam)} className="font-semibold text-[var(--color-accent)]">
            {name} question of the day
          </Link>
          {practicePath ? (
            <Link href={practicePath} className="font-semibold text-[var(--color-accent)]">
              {name} practice questions
            </Link>
          ) : null}
          {guidePath ? (
            <Link href={guidePath} className="font-semibold text-[var(--color-accent)]">
              {name} study guide
            </Link>
          ) : null}
        </p>
        <QotdPractice
          item={toPublicQotd(item)}
          dateIso={date}
          absoluteShareUrl={absoluteShareUrl}
        />
      </div>
      <NclexStickyTrialBar href={dailyTrialHref(exam)} board={exam} />
    </div>
  );
}

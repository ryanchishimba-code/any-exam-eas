import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { DailyTrialSticky } from "@/components/marketing/DailyTrialCta";
import { QotdPractice } from "@/components/marketing/QotdPractice";
import {
  getQotdForExam,
  isQotdExamSlug,
  parseQotdDate,
  qotdAbsoluteUrl,
  qotdPath,
  todayIsoCentral,
  toPublicQotd,
} from "@/lib/demo/qotd";
import { EXAM_CATALOG, EXAM_SLUGS } from "@/lib/edtech/exams";
import { qotdDatedTitle, qotdMetaDescription } from "@/lib/demo/qotd-titles";
import { getSiteUrl } from "@/lib/seo";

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

  return (
    <div className="aee-qotd-page">
      <div className="aee-qotd-page__inner">
        <p className="mb-4 text-sm">
          <Link href={qotdPath(exam)} className="font-semibold text-[var(--color-accent)]">
            {name} Question of the Day
          </Link>
        </p>
        <QotdPractice
          item={toPublicQotd(item)}
          dateIso={date}
          absoluteShareUrl={absoluteShareUrl}
        />
      </div>
      <DailyTrialSticky board={exam} />
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { FreePracticeLink } from "@/components/marketing/free-practice/FreePracticeLink";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import {
  formatQotdDisplayDate,
  getQotdForExam,
  getQotdHubFeatured,
  qotdPath,
  todayIsoCentral,
} from "@/lib/demo/qotd";
import { EXAM_CATALOG, EXAM_SLUGS } from "@/lib/edtech/exams";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { QOTD_HUB_TITLE } from "@/lib/demo/qotd-titles";
import { getSiteUrl } from "@/lib/seo";
import { publicBreadcrumbJsonLd, publicLearningResourceJsonLd } from "@/lib/seo/public-schema";
import { NclexStickyTrialBar } from "@/components/marketing/board-landing/NclexStickyTrialBar";
import { DailyInboxCapture } from "@/components/marketing/DailyInboxCapture";
import { DailyTrialLink } from "@/components/marketing/DailyTrialCta";
import { dailyTrialHref } from "@/lib/marketing/daily-trial";
import type { ExamSlug } from "@/types/edtech";

/**
 * Today’s six-board set follows the America/Chicago calendar date. A one-minute
 * cache keeps the hub off the dynamic path; it rotates within a minute of
 * midnight Central instead of waiting for the next deploy.
 */
export const revalidate = 60;

const DAILY_HUB_DESCRIPTION =
  "A free daily practice question for NCLEX, USMLE, NAPLEX, PANCE, AANP FNP, and NPTE-PT. Answer without signup, then start a free trial for your exam.";

export const metadata: Metadata = {
  title: { absolute: QOTD_HUB_TITLE },
  description: DAILY_HUB_DESCRIPTION,
  alternates: { canonical: `${getSiteUrl()}/daily` },
  openGraph: {
    title: QOTD_HUB_TITLE,
    description: DAILY_HUB_DESCRIPTION,
    url: `${getSiteUrl()}/daily`,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: QOTD_HUB_TITLE,
    description: DAILY_HUB_DESCRIPTION,
  },
};

export default function DailyHubPage() {
  const today = todayIsoCentral();
  const featured = getQotdHubFeatured(today);
  const featuredItem = featured ? getQotdForExam(featured, today) : null;
  if (!featured || !featuredItem) notFound();
  const featuredName = EXAM_CATALOG[featured].shortName;

  return (
    <div className="aee-qotd-hub" data-signup-exam={featured}>
      <JsonLdScript data={publicBreadcrumbJsonLd([{ name: "Question of the Day", path: "/daily" }])} />
      <JsonLdScript
        data={publicLearningResourceJsonLd({
          name: QOTD_HUB_TITLE,
          description: DAILY_HUB_DESCRIPTION,
          path: "/daily",
          learningResourceType: "Practice problem",
        })}
      />
      <div className="aee-qotd-hub__inner">
        <p className="aee-qotd-hub__eyebrow">AnyExamEasy</p>
        <h1 className="aee-qotd-hub__title">Question of the Day</h1>
        <p className="aee-qotd-hub__lede">
          One free board-style item per exam, every day. No account required to try — share
          with classmates and start a free trial when you&apos;re ready.
        </p>
        <FreePracticeLink />
        <DailyInboxCapture />
        <p className="aee-qotd-hub__date">{formatQotdDisplayDate(today)}</p>
        <p className="aee-qotd-hub__lede">
          <Link href="/daily-vitals" prefetch={false}>
            Daily Vitals
          </Link>{" "}
          is the free one-word case, beside the daily crossword.
        </p>

        <section className="aee-qotd-hub__featured" aria-labelledby="featured-qotd">
          <p className="aee-qotd-hub__featured-label">Today&apos;s featured board</p>
          <h2 id="featured-qotd" className="aee-qotd-hub__featured-title">
            {featuredName}
          </h2>
          <p className="aee-qotd-hub__featured-stem">{featuredItem.stem}</p>
          <div className="aee-qotd-hub__featured-actions">
            <Link
              href={qotdPath(featured)}
              prefetch={false}
              className="aee-flagship-cta aee-flagship-cta--primary aee-flagship-cta--hero group inline-flex items-center gap-2"
            >
              {featuredName} question of the day
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <DailyTrialLink
              board={featured}
              placement="below_question"
              className="aee-flagship-cta aee-flagship-cta--secondary"
            >
              Start 5-day free trial
            </DailyTrialLink>
          </div>
        </section>

        <section aria-labelledby="all-boards-qotd">
          <h2 id="all-boards-qotd" className="aee-qotd-hub__grid-title">
            All boards today
          </h2>
          <ul className="aee-qotd-hub__grid">
            {EXAM_SLUGS.map((slug: ExamSlug) => {
              const item = getQotdForExam(slug, today);
              if (!item) return null;
              return (
                <li key={slug}>
                  <Link
                    href={qotdPath(slug)}
                    prefetch={false}
                    className="aee-qotd-hub__card"
                  >
                    <span
                      className="aee-qotd-hub__card-exam"
                      style={{ color: item.examColor }}
                    >
                      {EXAM_CATALOG[slug].shortName} question of the day
                    </span>
                    <span className="aee-qotd-hub__card-stem">{item.stem}</span>
                    <span className="aee-qotd-hub__card-cta">Answer →</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
      <NclexStickyTrialBar href={dailyTrialHref(featured)} board={featured} />
    </div>
  );
}

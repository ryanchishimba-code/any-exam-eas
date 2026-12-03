import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DailyVitalsDay } from "@/components/daily-vitals/DailyVitalsDay";
import { dayMetadata } from "@/lib/daily-vitals/metadata";
import { parseDailyVitalsDate, todayIsoCentral } from "@/lib/daily-vitals/schedule";

/**
 * Same one-minute window as the crossword. Invalid dates 404 without
 * connection(): that call opts an ISR fallback into dynamic rendering at
 * request time and Next responds 500 (DYNAMIC_SERVER_USAGE). A future ISO
 * date stays a cached 404 only until this window elapses.
 */
export const revalidate = 60;
export const dynamicParams = true;

export function generateStaticParams() {
  return [{ date: todayIsoCentral() }];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ date: string }>;
}): Promise<Metadata> {
  const { date } = await params;
  if (!parseDailyVitalsDate(date)) {
    return {};
  }
  return dayMetadata(date);
}

export default async function DailyVitalsDatedPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!parseDailyVitalsDate(date)) {
    notFound();
  }
  return <DailyVitalsDay date={date} />;
}

import dynamic from "next/dynamic";
import { toPublicPuzzle } from "@/lib/daily-vitals/bank";
import { todayIsoCentral } from "@/lib/daily-vitals/schedule";

const DailyVitalsPlayer = dynamic(() =>
  import("@/components/daily-vitals/DailyVitalsPlayer").then((m) => m.DailyVitalsPlayer)
);

export function DailyVitalsDay({ date }: { date: string }) {
  const now = new Date();
  const puzzle = toPublicPuzzle(date, now);
  if (!puzzle) return null;
  return <DailyVitalsPlayer puzzle={puzzle} today={todayIsoCentral(now)} />;
}

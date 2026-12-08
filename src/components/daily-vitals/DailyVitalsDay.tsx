import dynamic from "next/dynamic";
import { NclexStickyTrialBar } from "@/components/marketing/board-landing/NclexStickyTrialBar";
import { toPublicPuzzle } from "@/lib/daily-vitals/bank";
import { todayIsoCentral } from "@/lib/daily-vitals/schedule";

const DailyVitalsPlayer = dynamic(() =>
  import("@/components/daily-vitals/DailyVitalsPlayer").then((m) => m.DailyVitalsPlayer)
);

export function DailyVitalsDay({ date }: { date: string }) {
  const now = new Date();
  const puzzle = toPublicPuzzle(date, now);
  if (!puzzle) return null;
  return (
    <div data-signup-exam={puzzle.board}>
      <DailyVitalsPlayer puzzle={puzzle} today={todayIsoCentral(now)} />
      <NclexStickyTrialBar href={puzzle.trialHref} board={puzzle.board} />
    </div>
  );
}

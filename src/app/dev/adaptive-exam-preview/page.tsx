import { notFound } from "next/navigation";
import { FullExamCatPracticeBand } from "@/components/exam/FullExamCatPracticeBand";
import { feUi } from "@/lib/study/full-exam-ui";
import { cn } from "@/lib/utils";
import type { FullExamCatOutcome } from "@/types/full-exam";

export const metadata = {
  title: "Adaptive exam preview",
  robots: { index: false, follow: false },
};

const outcome: FullExamCatOutcome = {
  questionNumber: 92,
  ability: 0.8,
  se: 0.2,
  call: "above",
  difficulty: "hard",
  correctCount: 70,
  incorrectCount: 22,
  isComplete: true,
  stopReason: "confidence",
  profileId: "nclex",
  itemCount: 92,
  practiceBand: {
    label: "Above the practice line",
    hint: "Stopped after 92 items. The pattern was stable.",
  },
};

/** Local fixture for the practice-line result and the exam Next button. */
export default function AdaptiveExamPreviewPage() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_TOUR_PREVIEW !== "1") {
    notFound();
  }

  return (
    <div className="mx-auto w-full max-w-lg space-y-6 px-4 py-6">
      <FullExamCatPracticeBand
        catOutcome={outcome}
        action={{ href: "/dashboard", label: "Review missed questions" }}
      />
      <div className={cn(feUi.glassFooter, "static")}>
        <div className="mx-auto max-w-lg px-4 py-3">
          <button type="button" className={cn(feUi.footerBtnDark, "min-h-12 w-full")}>
            Next
          </button>
        </div>
      </div>
    </div>
  );
}

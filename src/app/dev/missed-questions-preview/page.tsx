import { notFound } from "next/navigation";
import { DashboardMissedQuestions } from "@/components/dashboard/DashboardMissedQuestions";
import { studyUi } from "@/lib/study/study-ui";

export const metadata = {
  title: "Missed questions preview",
  robots: { index: false, follow: false },
};

/** Local fixture for screenshots. Not available in production. */
export default function MissedQuestionsPreviewPage() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_TOUR_PREVIEW !== "1") {
    notFound();
  }

  return (
    <div data-missed-preview className="mx-auto w-full max-w-5xl space-y-8 px-4 py-6 sm:px-6">
      <DashboardMissedQuestions fieldId="nursing" dueCount={8} />
      <section aria-label="Review step" className="space-y-3">
        <p className="text-[13px] font-semibold text-[var(--color-ink)]">Review step</p>
        <p className="text-[15px] leading-relaxed text-[var(--color-ink)]">
          The airway comes first. Stridor means the upper airway is closing.
        </p>
        <button type="button" className={`w-full sm:w-auto sm:min-w-40 ${studyUi.sessionPrimaryBtn}`}>
          Next
        </button>
      </section>
      <section aria-label="Nothing due" className="space-y-2">
        <p className="text-[13px] text-[var(--color-ink-muted)]">Nothing due. The card stays hidden.</p>
        <DashboardMissedQuestions fieldId="pharmacy" dueCount={0} />
      </section>
    </div>
  );
}

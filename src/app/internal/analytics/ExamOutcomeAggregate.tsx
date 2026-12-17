import { loadExamOutcomeAggregate } from "@/lib/learning/exam-outcome/service";
import { EXAM_OUTCOME_LABEL } from "@/lib/learning/exam-outcome/kinds";

function rateLabel(passRate: number | null): string {
  if (passRate == null) return "—";
  return `${passRate}%`;
}

/** Admin counts by board. No names, emails, or notes. */
export async function ExamOutcomeAggregate() {
  let boards: Awaited<ReturnType<typeof loadExamOutcomeAggregate>> = null;
  let failed = false;
  try {
    boards = await loadExamOutcomeAggregate();
    if (!boards) failed = true;
  } catch (error) {
    console.error("[internal] exam outcome aggregate", error);
    failed = true;
  }

  return (
    <section className="border-t border-black/10 pt-10">
      <h2 className="text-xl font-semibold tracking-tight text-[var(--color-ink)]">Exam result check-in</h2>
      <p className="mt-1 max-w-2xl text-[16px] leading-relaxed text-[var(--color-ink)]">
        Self-reported counts by board. Pass rate is passed divided by passed and didn&apos;t pass.
        Rescheduled and not now stay separate.
      </p>
      {failed || !boards ? (
        <p className="mt-4 text-[16px] text-[var(--color-ink)]">Outcome counts are unavailable right now.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-[16px] text-[var(--color-ink)]">
            <thead>
              <tr className="border-b border-black/10">
                <th className="py-2 pr-4 font-semibold">Board</th>
                <th className="py-2 pr-4 font-semibold">{EXAM_OUTCOME_LABEL.PASSED}</th>
                <th className="py-2 pr-4 font-semibold">{EXAM_OUTCOME_LABEL.FAILED}</th>
                <th className="py-2 pr-4 font-semibold">{EXAM_OUTCOME_LABEL.RESCHEDULED}</th>
                <th className="py-2 pr-4 font-semibold">{EXAM_OUTCOME_LABEL.SKIPPED}</th>
                <th className="py-2 font-semibold">Pass rate</th>
              </tr>
            </thead>
            <tbody>
              {boards.map((board) => (
                <tr key={board.fieldId} className="border-b border-black/5">
                  <td className="py-2 pr-4 font-semibold">{board.label}</td>
                  <td className="py-2 pr-4 tabular-nums">{board.passed}</td>
                  <td className="py-2 pr-4 tabular-nums">{board.failed}</td>
                  <td className="py-2 pr-4 tabular-nums">{board.rescheduled}</td>
                  <td className="py-2 pr-4 tabular-nums">{board.skipped}</td>
                  <td className="py-2 tabular-nums">{rateLabel(board.passRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

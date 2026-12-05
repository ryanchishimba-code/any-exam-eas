import { getLandingMcqSample } from "@/lib/demo/landing-samples";
import type { ExamSlug } from "@/types/edtech";

const LETTERS = ["A", "B", "C", "D"] as const;

/** Public Top 500 card. Shown only on boards that include that deck. */
const DRUG_CARD_EXAMS = new Set<ExamSlug>(["nclex", "naplex"]);

/**
 * Desktop product frame. The sample is the published landing item for the
 * exam the student arrived with. Other boards never appear in this panel.
 */
export function AuthProductVisual({ exam = "nclex" }: { exam?: ExamSlug | "" }) {
  const sampleExam: ExamSlug = exam || "nclex";
  const sample = getLandingMcqSample(sampleExam);

  return (
    <aside className="aee-auth-visual" aria-hidden="true">
      <div className="aee-auth-device">
        <div className="aee-auth-device-bar">
          <span>Question bank</span>
          <span>{sample.examLabel}</span>
        </div>
        <p className="aee-auth-device-stem">{sample.stem}</p>
        <ol className="aee-auth-device-options">
          {sample.options.map((option, index) => {
            const correct = option === sample.correct;
            return (
              <li key={option} data-correct={correct ? "true" : "false"}>
                <span>{LETTERS[index] ?? String(index + 1)}</span>
                {option}
              </li>
            );
          })}
        </ol>
        <div className="aee-auth-device-rationale">
          <p>Rationale</p>
          <p>{sample.rationale}</p>
        </div>
      </div>
      {exam && DRUG_CARD_EXAMS.has(exam) ? (
        <div className="aee-auth-device aee-auth-drug">
          <div className="aee-auth-device-bar">
            <span>Top 500 drug card</span>
            <span>{exam === "naplex" ? "NAPLEX" : "NCLEX"}</span>
          </div>
          <p className="aee-auth-device-stem">Metformin</p>
          <p className="aee-auth-device-caption">Biguanide · generic and class on the card.</p>
        </div>
      ) : null}
      <p className="aee-auth-device-caption">Every question explained.</p>
    </aside>
  );
}

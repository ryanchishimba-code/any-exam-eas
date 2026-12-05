"use client";

import { useState } from "react";
import { SessionAwareTrialCta } from "@/components/marketing/SessionAwareTrialCta";
import { getLandingMcqSample } from "@/lib/demo/landing-samples";
import { formatPublicTrialOfferLine } from "@/lib/site";
import type { ExamSlug } from "@/types/edtech";

const LETTERS = ["A", "B", "C", "D"] as const;

/** One live sample near the trial button. Answer first, then the rationale. */
export function BoardTryQuestion({
  exam,
  trialHref,
  ctaName,
}: {
  exam: ExamSlug;
  trialHref: string;
  ctaName: string;
}) {
  const sample = getLandingMcqSample(exam);
  const [picked, setPicked] = useState<string | null>(null);
  const answered = picked != null;
  const headingId = `${exam}-sample-heading`;

  return (
    <section className="bl-section bl-nclex-sample" aria-labelledby={headingId}>
      <h2 id={headingId}>Try one question</h2>
      <p className="bl-nclex-sample__stem">{sample.stem}</p>
      <ol className="bl-nclex-sample__options">
        {sample.options.map((option, index) => {
          const selected = picked === option;
          const correct = option === sample.correct;
          return (
            <li key={option}>
              <button
                type="button"
                data-correct={answered && correct ? "true" : undefined}
                data-selected={selected ? "true" : undefined}
                aria-pressed={selected}
                onClick={() => setPicked(option)}
              >
                <span>{LETTERS[index]}</span>
                {option}
              </button>
            </li>
          );
        })}
      </ol>
      {answered ? (
        <>
          <p className="bl-nclex-sample__rationale">
            <strong>Rationale. </strong>
            {sample.rationale}
          </p>
          <SessionAwareTrialCta
            trialHref={trialHref}
            trialLabel="Start 5-day free trial, no card required"
            signedOutCtaName={ctaName}
            location={`${exam}_sample`}
          />
          <p className="bl-offer-line">{formatPublicTrialOfferLine()}</p>
        </>
      ) : (
        <p className="bl-nclex-sample__hint">Pick an answer. The rationale opens after you choose.</p>
      )}
    </section>
  );
}

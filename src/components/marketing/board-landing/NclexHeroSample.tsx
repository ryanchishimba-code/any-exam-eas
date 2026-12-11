"use client";

import { useState } from "react";
import { SessionAwareTrialCta } from "@/components/marketing/SessionAwareTrialCta";
import { getLandingMcqSample } from "@/lib/demo/landing-samples";
import { CONSENTED_TESTIMONIAL_SEEDS } from "@/lib/testimonials/consented-seed";

const LETTERS = ["A", "B", "C", "D"] as const;
const PROOF_NAMES = ["Nathan C.", "Priscilla J."] as const;

/** Same NCLEX item as signup. Answer first, then the rationale, then the trial. */
export function NclexHeroSample({ trialHref }: { trialHref: string }) {
  const sample = getLandingMcqSample("nclex");
  const [picked, setPicked] = useState<string | null>(null);
  const answered = picked != null;
  const quotes = PROOF_NAMES.map((name) =>
    CONSENTED_TESTIMONIAL_SEEDS.find((row) => row.name === name)
  ).filter((row) => row != null);

  return (
    <section className="bl-section bl-nclex-sample" aria-labelledby="nclex-sample-heading">
      <h2 id="nclex-sample-heading">Try one question</h2>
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
          <div className="bl-nclex-sample__trial">
            <SessionAwareTrialCta
              trialHref={trialHref}
              trialLabel="Keep going — start your free trial"
              signedOutCtaName="nclex_sample_trial"
              location="nclex_sample"
            />
            <p className="bl-nclex-sample__risk">No card. Cancel anytime.</p>
          </div>
          <div className="bl-nclex-sample__proof">
            {quotes.map((row) => (
              <figure key={row.id}>
                <blockquote>
                  <p>{row.quote}</p>
                </blockquote>
                <figcaption>
                  {row.name} · {row.exam}
                </figcaption>
              </figure>
            ))}
          </div>
        </>
      ) : (
        <p className="bl-nclex-sample__hint">Pick an answer. The rationale opens after you choose.</p>
      )}
    </section>
  );
}

import { BOARD_VALUE_POINTS } from "@/lib/marketing/board-landing/board-hero-marketing";
import type { BoardSlug } from "@/lib/marketing/board-landing/board-theme";
import { formatMonthlyPrice } from "@/lib/site";

function ValueIcon({ index }: { index: number }) {
  if (index === 1) {
    return (
      <svg viewBox="0 0 32 32" aria-hidden>
        <rect x="7" y="5" width="18" height="22" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M11 12h10M11 16h10M11 20h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (index === 2) {
    return (
      <svg viewBox="0 0 32 32" aria-hidden>
        <circle cx="16" cy="16" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M16 11v6l4 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" aria-hidden>
      <path d="M8 22l5-10 4 6 3-4 4 8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

/** Three short value points, as icons. The words stay the board’s own. */
export function BoardValueRow({ board }: { board: BoardSlug }) {
  return (
    <ul className="bl-value-row">
      {BOARD_VALUE_POINTS[board].map((point, index) => (
        <li key={point}>
          <span className="bl-value-row__icon" aria-hidden>
            <ValueIcon index={index} />
          </span>
          <p>{point}</p>
        </li>
      ))}
    </ul>
  );
}

/** Question, rationale, then the Roadmap. No timing claim. */
export function BoardHowItWorks() {
  const steps = [
    { n: "1", title: "Question", body: "A board-style item from this bank." },
    { n: "2", title: "Rationale", body: "Every choice explained." },
    { n: "3", title: "Weak areas", body: "Roadmap marks the topics you miss." },
  ];
  return (
    <section className="bl-explain" aria-labelledby="how-heading">
      <h2 id="how-heading">How it works</h2>
      <ol className="bl-how">
        {steps.map((step) => (
          <li key={step.n}>
            <span>{step.n}</span>
            <strong>{step.title}</strong>
            <p>{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * The public trial, as a timeline. 100 and 5 days are the published offer.
 * Nothing here is a daily quota.
 */
export function BoardTrialTimeline() {
  const price = formatMonthlyPrice("pro");
  const marks = [
    { when: "Day 1", title: "Start", body: "No card on file." },
    { when: "Days 1–5", title: "100 questions", body: "Use them across the five days." },
    { when: "Day 5", title: `${price}/month`, body: "Then this price, or cancel." },
  ];
  return (
    <section className="bl-explain" aria-labelledby="trial-timeline-heading">
      <h2 id="trial-timeline-heading">Five days. No card.</h2>
      <ol className="bl-trial-line">
        {marks.map((mark) => (
          <li key={mark.when}>
            <span>{mark.when}</span>
            <strong>{mark.title}</strong>
            <p>{mark.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

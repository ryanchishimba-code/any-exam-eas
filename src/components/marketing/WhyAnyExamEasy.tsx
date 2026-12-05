import { SessionAwareTrialCta } from "@/components/marketing/SessionAwareTrialCta";
import { CONSENTED_TESTIMONIAL_SEEDS } from "@/lib/testimonials/consented-seed";
import "@/styles/why-anyexameasy.css";

const FACTS = [
  {
    title: "Seven exams",
    body: "NCLEX, NAPLEX, MPJE, USMLE, PANCE, FNP, and NPTE-PT.",
  },
  {
    title: "A rationale",
    body: "Every choice is explained.",
  },
  {
    title: "Adaptive exams",
    body: "One full-length exam is included in the trial.",
  },
  {
    title: "NGN case studies",
    body: "Next Generation cases are in the NCLEX bank.",
  },
  {
    title: "A roadmap",
    body: "It follows the outline for your board.",
  },
] as const;

function quotesForBoard(board?: string) {
  const allowed = new Set(["Nathan C.", "Priscilla J.", "N., PA"]);
  const rows = CONSENTED_TESTIMONIAL_SEEDS.filter(
    (row) => row.quote.trim().length > 0 && allowed.has(row.name)
  );
  if (!board) return rows.filter((row) => row.showOnHome !== false).slice(0, 2);
  const needle = board.toLowerCase();
  const matched = rows.filter((row) => row.exam.toLowerCase().includes(needle) || (needle === "aanp-fnp" && row.exam.toLowerCase().includes("fnp")));
  return matched.slice(0, 2);
}

/** True product facts and consented quotes. No competitor names and no pass promise. */
export function WhyAnyExamEasy({
  board,
  trialHref,
  showQuotes = true,
  home = false,
}: {
  board?: string;
  trialHref: string;
  showQuotes?: boolean;
  /** Homepage shows three facts. Board pages keep the longer list. */
  home?: boolean;
}) {
  const quotes = quotesForBoard(board);
  const homeTitles = new Set(["Seven exams", "A rationale", "A roadmap"]);
  const facts = FACTS.filter((fact) => fact.title !== "NGN case studies" || board === "nclex").filter(
    (fact) => !home || homeTitles.has(fact.title)
  );

  return (
    <section className="why-aee" aria-labelledby="why-aee-heading">
      <div className="why-aee__inner">
        <p className="why-aee__kicker">Why AnyExamEasy</p>
        <h2 id="why-aee-heading">One study system for the board in front of you.</h2>
        <ul className="why-aee__facts">
          {facts.map((fact) => (
            <li key={fact.title}>
              <p className="why-aee__fact-title">{fact.title}</p>
              <p>{fact.body}</p>
            </li>
          ))}
        </ul>
        {showQuotes && quotes.length > 0 ? (
          <div className="why-aee__quotes">
            {quotes.map((quote) => (
              <figure key={quote.id}>
                <blockquote>
                  <p>{quote.quote}</p>
                </blockquote>
                <figcaption>
                  {quote.name} · {quote.exam}
                </figcaption>
              </figure>
            ))}
          </div>
        ) : null}
        <SessionAwareTrialCta
          trialHref={trialHref}
          signedOutCtaName="why_trial"
          location={board ? `why_${board}` : "why_home"}
        />
      </div>
    </section>
  );
}

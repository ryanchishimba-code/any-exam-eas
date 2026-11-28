import type { ReactNode } from "react";
import Link from "next/link";
import { TRIAL_LIFETIME_QUESTIONS } from "@/lib/billing-config";
import { formatPlanUsd, getBillingPlanTier } from "@/lib/billing-plans";
import { LANDING_TRIAL_HREF } from "@/lib/landing/trial-href";
import { PRICING_NONREFUNDABLE_NOTE, TESTIMONIAL_RESULTS_NOTE } from "@/lib/marketing/legal-copy";
import { pricingFaqItems } from "@/lib/marketing/pricing-faq";
import {
  formatMonthlyDailyUsd,
  pricingAboutLabel,
  pricingBoardRows,
} from "@/lib/marketing/pricing-page-model";
import type { LandingExamCountDisplay } from "@/lib/marketing/question-bank-counts";
import { TRIAL_DAYS } from "@/lib/site";
import { CONSENTED_TESTIMONIAL_SEEDS } from "@/lib/testimonials/consented-seed";

const QUOTE_ORDER = ["Nathan C.", "Priscilla J.", "Frank C.", "Steven", "Nick B.", "Mag B."] as const;

type PricingBelowFoldProps = {
  totalLabel: string;
  exams: Pick<LandingExamCountDisplay, "slug" | "countLabel">[];
  countNote: string;
};

function examShort(exam: string): string {
  if (exam.startsWith("NCLEX")) return "NCLEX";
  if (exam.startsWith("NAPLEX")) return "NAPLEX";
  if (exam.startsWith("PANCE")) return "PANCE";
  if (exam.includes("FNP")) return "FNP";
  return exam;
}

function Check() {
  return (
    <span className="check" aria-hidden="true">
      <svg viewBox="0 0 12 12" fill="none">
        <path
          d="M2.2 6.2 4.7 8.6 9.8 3.4"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function Item({ children }: { children: ReactNode }) {
  return (
    <li>
      <Check />
      <span>{children}</span>
    </li>
  );
}

export function PricingBelowFold({ totalLabel, exams, countNote }: PricingBelowFoldProps) {
  const monthly = getBillingPlanTier("pro", "monthly");
  const price = formatPlanUsd(monthly.totalUsd);
  const daily = formatMonthlyDailyUsd(monthly.totalUsd);
  const about = pricingAboutLabel(totalLabel);
  const boards = pricingBoardRows(exams);
  const quotes = QUOTE_ORDER.map((name) => CONSENTED_TESTIMONIAL_SEEDS.find((row) => row.name === name)).filter(
    (row): row is (typeof CONSENTED_TESTIMONIAL_SEEDS)[number] => Boolean(row)
  );
  const questionCell = about ? `About ${about} questions` : "Question bank for all six boards";

  return (
    <>
      <section id="value-stack">
        <div className="wrap">
          <div className="sec-head reveal">
            <p className="sec-kicker">{"Here's what you're getting"}</p>
            <h2 className="stack-headline">Six board-prep programs. One price.</h2>
            {daily ? <p className="stack-day">{daily} a day</p> : null}
          </div>
          <div className="stack-card reveal">
            <div className="stack-group">
              <div className="stack-row stack-label">
                <span className="stack-name">Six board question banks</span>
                {about ? <span className="stack-meta">{about} questions</span> : null}
              </div>
              <ul className="stack-boards" role="list">
                {boards.map((board) => (
                  <li key={board.slug} role="listitem">
                    <span className={`dot ${board.chip}`} aria-hidden="true" />
                    <span>{board.label}</span>
                    {board.countLabel ? <span className="stack-count">{board.countLabel}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
            <div className="stack-row">
              <span className="stack-name">Roadmap</span>
              <span className="stack-meta">Personalized plan on the official blueprint</span>
            </div>
            <div className="stack-row">
              <span className="stack-name">Deep Dives</span>
              <span className="stack-meta">Review modules from missed questions</span>
            </div>
            <div className="stack-row">
              <span className="stack-name">Full-length timed exams</span>
              <span className="stack-meta">Board-day pacing</span>
            </div>
            <div className="stack-row">
              <span className="stack-name">Drug cards</span>
              <span className="stack-meta">Top 500 drugs</span>
            </div>
            <div className="stack-row">
              <span className="stack-name">Quick Bites</span>
              <span className="stack-meta">Video lectures with quizzes</span>
            </div>
            <div className="stack-row">
              <span className="stack-name">Study guides</span>
              <span className="stack-meta">All six boards</span>
            </div>
            <div className="stack-row">
              <span className="stack-name">Daily questions</span>
              <span className="stack-meta">Daily Vitals, Question of the Day, and the daily crossword</span>
            </div>
            <p className="stack-close">
              All of it for {price}/month after your {TRIAL_DAYS}-day free trial.
            </p>
          </div>
        </div>
      </section>

      <section id="included">
        <div className="wrap">
          <div className="sec-head reveal">
            <p className="sec-kicker">Pro includes</p>
            <h2>Everything included</h2>
            <p className="sec-lead">One plan for all six boards, with daily practice on the site included too.</p>
          </div>

          <div className="included-panel reveal">
            <div className="boards-row">
              <div className="group-head">
                <span className="ico ico-boards" aria-hidden="true">
                  <svg viewBox="0 0 18 18" fill="none">
                    <rect x="1.5" y="1.5" width="6" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.6" />
                    <rect x="10.5" y="1.5" width="6" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.6" />
                    <rect x="1.5" y="10.5" width="6" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.6" />
                    <rect x="10.5" y="10.5" width="6" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.6" />
                  </svg>
                </span>
                <h3>Six boards, one plan</h3>
              </div>
              <div className="boards">
                {boards.map((board) => (
                  <span key={board.slug} className={`chip ${board.chip}`}>
                    {board.label}
                  </span>
                ))}
              </div>
            </div>
            <div className="included-cols">
              <div className="col">
                <div className="group-head">
                  <span className="ico ico-bank" aria-hidden="true">
                    <svg viewBox="0 0 18 18" fill="none">
                      <rect x="3" y="2" width="12" height="14" rx="2" stroke="currentColor" strokeWidth="1.6" />
                      <path
                        d="M6 6.5h6M6 9.5h6M6 12.5h3.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                  <h3>Question bank</h3>
                </div>
                <ul role="list">
                  <Item>
                    <b>{about ? `About ${about} questions` : "Questions across all six boards"}</b>
                  </Item>
                  <Item>A rationale for every option</Item>
                  <Item>Guideline-checked explanations with sources</Item>
                  <Item>Next Gen NCLEX case studies</Item>
                </ul>
              </div>
              <div className="col">
                <div className="group-head">
                  <span className="ico ico-study" aria-hidden="true">
                    <svg viewBox="0 0 18 18" fill="none">
                      <path d="M3 14.5c3-6 9-6 12-12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      <circle cx="14.2" cy="3.4" r="1.6" fill="currentColor" />
                      <path d="M3 14.5h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </span>
                  <h3>Study system</h3>
                </div>
                <ul role="list">
                  <Item>
                    <b>Roadmap.</b> A personalized study plan mapped to the official blueprint for your exam.
                  </Item>
                  <Item>
                    <b>Deep Dives.</b> Structured review modules you open from missed questions.
                  </Item>
                  <Item>
                    <b>Full-length timed exams</b> with <span className="nobr">board-day</span> pacing
                  </Item>
                  <Item>Practice progress</Item>
                  <Item>
                    <b>Quick Bites</b> video lectures with quizzes
                  </Item>
                  <Item>Study guides for all six boards</Item>
                </ul>
              </div>
              <div className="col">
                <div className="group-head">
                  <span className="ico ico-tools" aria-hidden="true">
                    <svg viewBox="0 0 18 18" fill="none">
                      <rect x="2" y="2" width="6.2" height="6.2" rx="1.6" fill="currentColor" />
                      <rect x="9.8" y="2" width="6.2" height="6.2" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
                      <rect x="2" y="9.8" width="6.2" height="6.2" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
                      <rect x="9.8" y="9.8" width="6.2" height="6.2" rx="1.6" fill="currentColor" opacity="0.55" />
                    </svg>
                  </span>
                  <h3>Tools and daily practice</h3>
                </div>
                <ul role="list">
                  <Item>Drug cards (Top 500 drugs)</Item>
                  <Item>Anatomy Explorer</Item>
                  <Item>Lab values and clinical calculators</Item>
                  <Item>
                    <b>Daily Vitals</b> — a free daily nursing case
                  </Item>
                  <Item>Question of the Day</Item>
                  <Item>Daily crossword</Item>
                </ul>
              </div>
            </div>
          </div>

          <p className="trial-callout reveal">
            The {TRIAL_DAYS}-day free trial includes{" "}
            <strong>
              {TRIAL_LIFETIME_QUESTIONS} questions across all six boards
            </strong>
            . No payment method required.
          </p>
        </div>
      </section>

      <section id="compare">
        <div className="wrap">
          <div className="sec-head reveal">
            <p className="sec-kicker">Compare</p>
            <h2>AnyExamEasy vs typical single-exam prep</h2>
            <p className="sec-lead">A plain look at what you get on one plan.</p>
          </div>
          <div className="compare-card reveal">
            <table className="compare">
              <thead>
                <tr>
                  <th scope="col" />
                  <th scope="col">AnyExamEasy</th>
                  <th scope="col">Typical single-exam prep</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Boards</th>
                  <td>
                    <span className="cmp-k">AnyExamEasy</span>Six boards on one plan
                  </td>
                  <td>
                    <span className="cmp-k">Typical prep</span>Usually one exam
                  </td>
                </tr>
                <tr>
                  <th scope="row">Questions</th>
                  <td>
                    <span className="cmp-k">AnyExamEasy</span>
                    {questionCell}
                  </td>
                  <td>
                    <span className="cmp-k">Typical prep</span>Usually limited to one exam
                  </td>
                </tr>
                <tr>
                  <th scope="row">Roadmap</th>
                  <td>
                    <span className="cmp-k">AnyExamEasy</span>Included
                  </td>
                  <td>
                    <span className="cmp-k">Typical prep</span>Often extra
                  </td>
                </tr>
                <tr>
                  <th scope="row">Deep Dives</th>
                  <td>
                    <span className="cmp-k">AnyExamEasy</span>Included
                  </td>
                  <td>
                    <span className="cmp-k">Typical prep</span>Often extra
                  </td>
                </tr>
                <tr>
                  <th scope="row">Full-length timed exams</th>
                  <td>
                    <span className="cmp-k">AnyExamEasy</span>Included
                  </td>
                  <td>
                    <span className="cmp-k">Typical prep</span>Often extra
                  </td>
                </tr>
                <tr>
                  <th scope="row">Billing</th>
                  <td>
                    <span className="cmp-k">AnyExamEasy</span>
                    {price}/month, cancel anytime
                  </td>
                  <td>
                    <span className="cmp-k">Typical prep</span>Varies
                  </td>
                </tr>
                <tr>
                  <th scope="row">Trial</th>
                  <td>
                    <span className="cmp-k">AnyExamEasy</span>
                    {TRIAL_DAYS} days free, no card needed
                  </td>
                  <td>
                    <span className="cmp-k">Typical prep</span>Varies
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="compare-note">General comparison; features vary by provider.</p>
        </div>
      </section>

      <section id="quotes">
        <div className="wrap">
          <div className="sec-head reveal">
            <p className="sec-kicker">From students</p>
            <h2>What students say</h2>
          </div>
          <div className="quotes">
            {quotes.map((row, index) => (
              <blockquote key={row.id} className={`q reveal d${index + 1}`}>
                <p>“{row.quote}”</p>
                <footer>
                  {row.name} ({examShort(row.exam)})
                </footer>
              </blockquote>
            ))}
          </div>
          <p className="results-note">{TESTIMONIAL_RESULTS_NOTE}</p>
        </div>
      </section>

      <section id="faq">
        <div className="wrap">
          <div className="sec-head reveal">
            <p className="sec-kicker">FAQ</p>
            <h2>Questions before you start</h2>
          </div>
          <div className="faq reveal">
            {pricingFaqItems().map((item, index) => (
              <details key={item.question} {...(index === 0 ? { open: true } : {})}>
                <summary>{item.question}</summary>
                <p className="ans">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <div className="fine-wrap">
        <div className="wrap">
          <div className="fine">
            <p>{countNote}</p>
            <p>{PRICING_NONREFUNDABLE_NOTE}</p>
          </div>
        </div>
      </div>

      <section id="final-cta">
        <div className="wrap">
          <p className="sec-kicker">Start today</p>
          <h2>Try it out for free. No commitment.</h2>
          <p className="final-sub">
            {TRIAL_DAYS} days free, then {price}/month
          </p>
          <Link className="btn btn-primary btn-lg" href={LANDING_TRIAL_HREF} prefetch={false}>
            Start {TRIAL_DAYS}-day free trial, no card needed
          </Link>
          <p className="final-note">No card needed. Cancel anytime in Settings.</p>
        </div>
      </section>

      <div className="sticky-cta" aria-label="Start your trial">
        <div>
          <div className="s-price">{price}/month</div>
          <div className="s-sub">{TRIAL_DAYS} days free. Cancel anytime.</div>
        </div>
        <Link className="btn btn-primary" href={LANDING_TRIAL_HREF} prefetch={false}>
          Start free trial
        </Link>
      </div>
    </>
  );
}

import {
  NCLEX_ALL_JOBS_MEDIAN_WAGE_USD,
  NCLEX_RN_MEDIAN_WAGE_USD,
  NCLEX_WAGE_EYEBROW,
  NCLEX_WAGE_SOURCE_LINE,
  NCLEX_WAGE_SOURCE_URL,
  formatAnnualWage,
  nclexAllJobsBarPercent,
} from "@/lib/marketing/nclex-wage";

/** Two-bar wage comparison. Text carries the numbers; the bars are the picture. */
export function NclexWageChart() {
  const allJobsPercent = nclexAllJobsBarPercent();

  return (
    <figure className="nclex-wage">
      <p className="nclex-wage__eyebrow" id="nclex-wage-title">
        {NCLEX_WAGE_EYEBROW}
      </p>
      <div className="nclex-wage__plot">
        <div className="nclex-wage__col">
          <span className="nclex-wage__badge" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="14" height="14" focusable="false">
              <path
                d="M8 2.5v9M8 2.5 4.5 6M8 2.5 11.5 6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <div className="nclex-wage__track" aria-hidden="true">
            <div className="nclex-wage__bar nclex-wage__bar--rn" style={{ height: "100%" }} />
          </div>
          <p className="nclex-wage__role">Registered nurse</p>
          <p className="nclex-wage__pay">{formatAnnualWage(NCLEX_RN_MEDIAN_WAGE_USD)}</p>
        </div>
        <div className="nclex-wage__col">
          <div className="nclex-wage__track" aria-hidden="true">
            <div
              className="nclex-wage__bar nclex-wage__bar--all"
              style={{ height: `${allJobsPercent}%` }}
            />
          </div>
          <p className="nclex-wage__role">All U.S. jobs</p>
          <p className="nclex-wage__pay">{formatAnnualWage(NCLEX_ALL_JOBS_MEDIAN_WAGE_USD)}</p>
        </div>
      </div>
      <figcaption className="nclex-wage__source">
        <a href={NCLEX_WAGE_SOURCE_URL}>{NCLEX_WAGE_SOURCE_LINE}</a>
      </figcaption>
    </figure>
  );
}

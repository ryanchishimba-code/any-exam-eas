import { nclexReviewLines, NCLEX_REVIEW_HEADING } from "@/lib/marketing/nclex-review-strip";

/** Real text. No client script, no image, no pass claim. */
export function NclexReviewStrip() {
  const lines = nclexReviewLines();
  return (
    <section className="bl-section bl-section--tight bl-review" aria-labelledby="bl-review-heading">
      <h2 id="bl-review-heading">{NCLEX_REVIEW_HEADING}</h2>
      <ul className="bl-review__list">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}

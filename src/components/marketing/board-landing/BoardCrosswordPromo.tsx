import Link from "next/link";
import "@/styles/free-practice.css";
import { CROSSWORD_PRACTICE_NOTE, boardProfile, type CrosswordBoard } from "@/lib/crossword/boards";
import { crosswordBoardPath } from "@/lib/crossword/schedule";

/** Same promo pattern as the free-practice link already on each board page. */
export function BoardCrosswordPromo({
  board,
  tone = "button",
}: {
  board: CrosswordBoard;
  tone?: "button" | "text";
}) {
  const profile = boardProfile(board);
  const headingId = `crossword-promo-${board}`;
  const text = tone === "text";

  return (
    <section className={text ? "fp-promo fp-promo--quiet" : "fp-promo"} aria-labelledby={headingId}>
      {text ? null : (
        <p className="fp-promo__title" id={headingId}>
          Free {profile.shortName} crossword
        </p>
      )}
      <Link
        href={crosswordBoardPath(board)}
        className={text ? "fp-text-link" : "aee-flagship-cta aee-flagship-cta--primary"}
        id={text ? headingId : undefined}
      >
        {text ? `Free ${profile.shortName} crossword` : "Play today's crossword"}
      </Link>
      <p className="fp-promo__note">
        {profile.lede} No account required. {CROSSWORD_PRACTICE_NOTE}{" "}
        <Link href="/daily-vitals">Play Daily Vitals</Link>, the free one-word case.
      </p>
    </section>
  );
}

import Link from "next/link";
import { publicBoardLink } from "@/lib/seo/public-board-links";
import { publicStudyGuide, type PublicStudyGuideId } from "@/lib/study-guides/public-catalog";

/** Text links added to a board page. Same type, no new layout. */
export function BoardPublicLinks({ exam }: { exam: PublicStudyGuideId }) {
  const guide = publicStudyGuide(exam);
  const board = publicBoardLink(exam);
  const links = [
    { href: board.guideHref, label: board.guideLabel },
    { href: board.dailyHref, label: board.dailyLabel },
    { href: guide.resourcePath, label: guide.resourceLabel },
    { href: "/toolkit", label: "Toolkit" },
    { href: "/compare", label: "Compare" },
  ];
  return (
    <nav className="bl-band" aria-label={board.practiceLabel}>
      <p className="m-0 px-5 pt-3 text-sm leading-relaxed text-[var(--color-ink)]">
        {board.practiceLabel} with a rationale for every choice.
      </p>
      <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-2 px-5 py-3 text-sm">
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} className="font-semibold text-[#0f766e] underline-offset-2 hover:underline">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

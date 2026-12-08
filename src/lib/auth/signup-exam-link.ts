import {
  boardFromCookieHeader,
  boardFromPathname,
  boardFromSearchParams,
  hrefWithBoard,
  parseBoardSlug,
} from "@/lib/auth/board-intent";
import type { ExamSlug } from "@/types/edtech";

/** Longer slugs first so `aanp-fnp` wins over a shorter token inside it. */
const UTM_BOARD_SLUGS = ["aanp-fnp", "npte-pt", "nclex", "usmle", "naplex", "pance", "mpje"] as const;

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "utm"] as const;

export function examFromUtmValue(raw: string | null | undefined): ExamSlug | null {
  if (!raw) return null;
  const exact = parseBoardSlug(raw);
  if (exact) return exact;
  const lower = raw.toLowerCase();
  for (const slug of UTM_BOARD_SLUGS) {
    if (lower.includes(slug)) return parseBoardSlug(slug);
  }
  return null;
}

/** `?exam=`, `?board=`, `?field=`, then a board named in a utm param. */
export function examFromSignupSearch(search: string | URLSearchParams | null | undefined): ExamSlug | null {
  const params =
    search instanceof URLSearchParams
      ? search
      : new URLSearchParams((search ?? "").replace(/^\?/, ""));
  const direct = boardFromSearchParams(params);
  if (direct) return direct;
  for (const key of UTM_KEYS) {
    const found = examFromUtmValue(params.get(key));
    if (found) return found;
  }
  return null;
}

/** Board landing, study URL, or `/daily/:exam`. */
export function examFromPagePath(pathname: string | null | undefined): ExamSlug | null {
  const direct = boardFromPathname(pathname);
  if (direct) return direct;
  const parts = (pathname || "/").split("?")[0]?.split("/").filter(Boolean) ?? [];
  if (parts[0] === "daily" && parts[1]) return parseBoardSlug(parts[1]);
  return null;
}

/**
 * Exam to put on a signup link.
 * Page context wins, then the query string, then the last board cookie.
 */
export function resolveSignupExamForCta(input: {
  pathname?: string | null;
  search?: string | null;
  cookieHeader?: string | null;
  pageExam?: string | null;
}): ExamSlug | null {
  return (
    parseBoardSlug(input.pageExam) ??
    examFromPagePath(input.pathname) ??
    examFromSignupSearch(input.search) ??
    boardFromCookieHeader(input.cookieHeader)
  );
}

/** Adds `exam` and `board` when this signup URL does not already name one. */
export function signupHrefWithKnownExam(href: string, exam: ExamSlug | null): string {
  if (!exam) return href;
  let url: URL;
  try {
    url = new URL(href, "https://anyexameasy.local");
  } catch {
    return href;
  }
  if (url.pathname !== "/signup" && !url.pathname.endsWith("/signup")) return href;
  if (url.searchParams.get("exam") || url.searchParams.get("board")) return href;
  return hrefWithBoard(`${url.pathname}${url.search}${url.hash}`, exam);
}

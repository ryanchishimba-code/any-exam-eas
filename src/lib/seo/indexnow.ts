import { CANONICAL_ORIGIN, INDEXNOW_KEY, INDEXNOW_KEY_PATH } from "@/lib/seo/crawl-policy";
import { PUBLIC_STUDY_GUIDE_LIST } from "@/lib/study-guides/public-catalog";

/** One ping per isolate per six hours. A failed post clears the lock so the next sitemap fetch retries. */
let lastPingAt = 0;

/**
 * URLs Bing should recrawl after this SEO pass. The list is the hubs, the
 * public study guides, and the stable question-of-the-day pages — not every
 * chapter or dated archive.
 */
export function indexNowPriorityUrls(): string[] {
  const paths = new Set<string>(["/", "/free-guides", "/free-practice-questions", "/daily"]);
  for (const guide of PUBLIC_STUDY_GUIDE_LIST) {
    paths.add(guide.path);
    paths.add(guide.boardHref);
    paths.add(guide.dailyHref);
  }
  return [...paths].map((path) => (path === "/" ? CANONICAL_ORIGIN : `${CANONICAL_ORIGIN}${path}`));
}

export function pingIndexNow(urls: readonly string[]): void {
  if (process.env.NODE_ENV !== "production") return;
  if (urls.length === 0) return;
  const now = Date.now();
  if (now - lastPingAt < 6 * 60 * 60 * 1000) return;
  lastPingAt = now;
  void fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host: "www.anyexameasy.com",
      key: INDEXNOW_KEY,
      keyLocation: `${CANONICAL_ORIGIN}${INDEXNOW_KEY_PATH}`,
      urlList: urls.slice(0, 100),
    }),
  }).catch(() => {
    lastPingAt = 0;
  });
}

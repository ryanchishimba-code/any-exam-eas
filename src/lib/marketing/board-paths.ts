/** Board URL slugs. Kept separate so nav and pricing do not import exam SEO or study guides. */
export const MARKETING_BOARD_SLUGS = [
  "nclex",
  "usmle",
  "naplex",
  "pance",
  "aanp-fnp",
  "npte-pt",
] as const;

export type MarketingBoardSlug = (typeof MARKETING_BOARD_SLUGS)[number];

export const MARKETING_DARK_HERO_PATHS = new Set<string>([
  "/",
  "/about",
  ...MARKETING_BOARD_SLUGS.map((slug) => `/${slug}`),
]);

export function marketingExamKeyFromPath(pathname: string): MarketingBoardSlug | null {
  const slug = pathname.replace(/^\//, "").split("/")[0] ?? "";
  return (MARKETING_BOARD_SLUGS as readonly string[]).includes(slug)
    ? (slug as MarketingBoardSlug)
    : null;
}

export function marketingLandingPath(pathname: string): string {
  return (pathname || "/").split("?")[0] || "/";
}

/** Home, about, and the six public board landing pages (logo sits on the photo). */
export function isMarketingLandingPath(pathname: string): boolean {
  return MARKETING_DARK_HERO_PATHS.has(marketingLandingPath(pathname));
}

/** Footer signup on a board landing keeps that board. Other pages stay /signup. */
export function footerSignupHref(pathname: string): string {
  const path = marketingLandingPath(pathname).replace(/\/$/, "") || "/";
  const slug = path.slice(1);
  if ((MARKETING_BOARD_SLUGS as readonly string[]).includes(slug)) {
    return `/signup?exam=${slug}&board=${slug}`;
  }
  return "/signup";
}

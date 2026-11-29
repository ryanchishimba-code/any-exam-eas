/** Append a display width only for covers this app resizes. Share and CDN URLs stay put. */
export function sizedCoverSrc(url: string | null, width: number): string | null {
  if (!url) return null;
  if (!url.startsWith("/api/blog/")) return url;
  const join = url.includes("?") ? "&" : "?";
  return `${url}${join}w=${width}`;
}

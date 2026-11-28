import localFont from "next/font/local";

/**
 * Pricing display face. Loaded with next/font on /pricing only.
 *
 * The variable file includes opsz, wght, SOFT, and WONK. next/font/google
 * cannot fetch that file: Google's CSS URL has no extension, and that
 * download crashes the build (same reason Inter is self-hosted).
 */
export const fraunces = localFont({
  src: "./files/fraunces-latin.woff2",
  weight: "500 700",
  display: "swap",
  adjustFontFallback: "Times New Roman",
  preload: true,
  fallback: ["Times New Roman", "serif"],
  declarations: [{ prop: "font-family", value: "Fraunces" }],
  variable: "--font-pricing-display",
});

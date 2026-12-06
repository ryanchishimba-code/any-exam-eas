"use client";

import {
  FIRST_TOUCH_COOKIE,
  FIRST_TOUCH_MAX_AGE_SEC,
  FUNNEL_EVENT_COOKIE,
  type FirstTouchAttribution,
  attributionFromSearch,
  decodeFirstTouch,
  encodeFirstTouch,
  externalReferrer,
  hasFirstTouch,
  mergeFirstTouch,
} from "@/lib/marketing/first-touch";

const STORAGE_KEY = FIRST_TOUCH_COOKIE;

function readCookie(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    const prefix = `${name}=`;
    if (trimmed.startsWith(prefix)) return trimmed.slice(prefix.length);
  }
  return undefined;
}

function writeCookie(name: string, value: string, maxAge: number): void {
  // Apple's sign-in returns with a cross-site POST. Lax cookies are left behind
  // on that request, so the signup write never sees them. None+Secure is sent
  // on that POST. Local http cannot set a Secure cookie, so it stays Lax.
  const secure = window.location.protocol === "https:";
  const sameSite = secure ? "None" : "Lax";
  const secureAttr = secure ? "; Secure" : "";
  document.cookie = `${name}=${value}; Path=/; Max-Age=${maxAge}; SameSite=${sameSite}${secureAttr}`;
}

export function readClientFirstTouch(): FirstTouchAttribution {
  let fromStorage: FirstTouchAttribution = {};
  try {
    fromStorage = decodeFirstTouch(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    fromStorage = {};
  }
  const fromCookie = decodeFirstTouch(readCookie(FIRST_TOUCH_COOKIE));
  return mergeFirstTouch(fromCookie, fromStorage);
}

/** Store the first campaign once. A referrer-only visit still accepts later tags. */
export function captureFirstTouch(pageUrl: string, referrer: string): FirstTouchAttribution {
  const existing = readClientFirstTouch();
  let incoming: FirstTouchAttribution = {};
  try {
    const url = new URL(pageUrl);
    incoming = {
      ...attributionFromSearch(url.search),
      referrer: externalReferrer(referrer, url.origin),
    };
  } catch {
    incoming = {};
  }
  const captured = mergeFirstTouch(existing, incoming);
  if (hasFirstTouch(captured)) persistFirstTouch(captured);
  return captured;
}

/** Write the current page's tags before an OAuth redirect leaves this document. */
export function stampFirstTouchFromLocation(): void {
  if (typeof window === "undefined") return;
  try {
    captureFirstTouch(window.location.href, document.referrer);
  } catch {
    /* a blocked cookie must not stop signup */
  }
}

function persistFirstTouch(attr: FirstTouchAttribution): void {
  const encoded = encodeFirstTouch(attr);
  try {
    window.localStorage.setItem(STORAGE_KEY, encoded);
  } catch {
    /* private mode */
  }
  writeCookie(FIRST_TOUCH_COOKIE, encoded, FIRST_TOUCH_MAX_AGE_SEC);
}

export function consumeFunnelEventCookie(): string[] {
  const raw = readCookie(FUNNEL_EVENT_COOKIE);
  if (!raw) return [];
  writeCookie(FUNNEL_EVENT_COOKIE, "", 0);
  try {
    return decodeURIComponent(raw)
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

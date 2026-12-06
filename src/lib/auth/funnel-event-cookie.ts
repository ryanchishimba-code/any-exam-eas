import { cookies, headers } from "next/headers";
import {
  FIRST_TOUCH_COOKIE,
  FUNNEL_EVENT_COOKIE,
  attributionFromRefererHeader,
  decodeFirstTouch,
  mergeFirstTouch,
  readFirstTouchFromCookieHeader,
  type FirstTouchAttribution,
} from "@/lib/marketing/first-touch";

export async function readFirstTouchFromAuthCookies(): Promise<FirstTouchAttribution> {
  try {
    const headerList = await headers();
    const fromHeader = mergeFirstTouch(
      readFirstTouchFromCookieHeader(headerList.get("cookie")),
      attributionFromRefererHeader(headerList.get("referer"))
    );
    try {
      const jar = await cookies();
      const fromJar = decodeFirstTouch(jar.get(FIRST_TOUCH_COOKIE)?.value);
      return mergeFirstTouch(fromJar, fromHeader);
    } catch {
      return fromHeader;
    }
  } catch {
    return {};
  }
}

/** Short-lived cookie so the browser can send signup_success / trial_start after OAuth. */
export async function stampFunnelEventCookie(events: string[]): Promise<void> {
  const value = events.filter(Boolean).join(",");
  if (!value) return;
  try {
    const jar = await cookies();
    jar.set(FUNNEL_EVENT_COOKIE, value, {
      path: "/",
      maxAge: 10 * 60,
      sameSite: "lax",
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
    });
  } catch (error) {
    console.warn(
      "[funnel] event cookie skipped:",
      error instanceof Error ? error.message : error
    );
  }
}

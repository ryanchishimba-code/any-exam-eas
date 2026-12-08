"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CONVERSION_EVENTS, trackConversion } from "@/lib/analytics";
import {
  resolveSignupExamForCta,
  signupHrefWithKnownExam,
} from "@/lib/auth/signup-exam-link";

function sameOriginUrl(raw: string): URL | null {
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    return url;
  } catch {
    return null;
  }
}

/**
 * Signup links pick up a known exam at click time: the page, a query/utm
 * param, or the last board. Checkout links record checkout_started.
 * The href in the HTML stays stable so the first paint does not move.
 */
export function SignupExamBridge() {
  const router = useRouter();

  useEffect(() => {
    function knownExam(): ReturnType<typeof resolveSignupExamForCta> {
      const marked = document.querySelector("[data-signup-exam]")?.getAttribute("data-signup-exam");
      return resolveSignupExamForCta({
        pathname: window.location.pathname,
        search: window.location.search,
        cookieHeader: document.cookie,
        pageExam: marked,
      });
    }

    function onClick(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const anchor = (event.target as Element | null)?.closest("a");
      if (!anchor || anchor.target === "_blank") return;
      const raw = anchor.getAttribute("href");
      if (!raw || raw.startsWith("#")) return;
      const url = sameOriginUrl(raw);
      if (!url) return;

      if (url.pathname === "/checkout" || url.pathname.startsWith("/checkout/")) {
        trackConversion(CONVERSION_EVENTS.CHECKOUT_STARTED, {
          plan: url.searchParams.get("plan") || undefined,
          tier: url.searchParams.get("tier") || undefined,
          interval: url.searchParams.get("interval") || undefined,
        });
        return;
      }

      if (url.pathname !== "/signup") return;
      const next = signupHrefWithKnownExam(`${url.pathname}${url.search}${url.hash}`, knownExam());
      if (next === `${url.pathname}${url.search}${url.hash}`) return;
      event.preventDefault();
      router.push(next);
    }

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);

  return null;
}

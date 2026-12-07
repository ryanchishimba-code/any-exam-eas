"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { analytics } from "@/lib/analytics";
import { AUTH_LOGIN_PATH } from "@/lib/auth/verify-email-urls";
import "@/styles/sticky-trial-bar.css";

/** Logged-out mobile bar. Hides over the footer and when signed in. */
export function NclexStickyTrialBar({ href, board = "nclex" }: { href: string; board?: string }) {
  const { status } = useSession();
  const [footerVisible, setFooterVisible] = useState(false);

  useEffect(() => {
    const footer = document.querySelector("footer");
    if (!footer) return;
    const observer = new IntersectionObserver(
      ([entry]) => setFooterVisible(entry?.isIntersecting ?? false),
      { threshold: 0.08 }
    );
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  if (status === "authenticated" || footerVisible) return null;

  return (
    <div className="nclex-sticky-trial">
      <Link
        href={href}
        className="nclex-sticky-trial__cta"
        onClick={() => analytics.ctaClicked("board_sticky_trial", `sticky_${board}`)}
      >
        <span className="nclex-sticky-trial__label">Start my free trial — no card</span>
        <span className="nclex-sticky-trial__sub">Cancel anytime</span>
      </Link>
      <Link href={AUTH_LOGIN_PATH} className="nclex-sticky-trial__login">
        Log in
      </Link>
    </div>
  );
}

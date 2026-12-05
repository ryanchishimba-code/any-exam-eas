"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";

/** Logged-out mobile bar on /nclex. Hides over the footer and when signed in. */
export function NclexStickyTrialBar({ href }: { href: string }) {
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
      <Link href={href}>
        Start my free trial — no card
        <span>Cancel anytime</span>
      </Link>
    </div>
  );
}

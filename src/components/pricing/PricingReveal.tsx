"use client";

import { useEffect } from "react";

/** Fade sections in on scroll. Reduced motion and no IntersectionObserver stay visible. */
export function PricingReveal() {
  useEffect(() => {
    const root = document.querySelector(".aee-pricing");
    if (!root) return;
    const nodes = root.querySelectorAll(".reveal");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canObserve = "IntersectionObserver" in window;
    let reveal: IntersectionObserver | null = null;
    if (!canObserve || reduce) {
      nodes.forEach((el) => el.classList.add("in"));
    } else {
      reveal = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("in");
            reveal?.unobserve(entry.target);
          });
        },
        { threshold: 0.12, rootMargin: "0px 0px -8% 0px" }
      );
      nodes.forEach((el) => reveal?.observe(el));
    }

    const cta = root.querySelector(".plan .btn-primary");
    const bar = root.querySelector(".sticky-cta");
    let sticky: IntersectionObserver | null = null;
    if (canObserve && cta && bar) {
      sticky = new IntersectionObserver(([entry]) => {
        bar.classList.toggle("is-on", entry ? !entry.isIntersecting : false);
      });
      sticky.observe(cta);
    }

    return () => {
      reveal?.disconnect();
      sticky?.disconnect();
    };
  }, []);

  return null;
}

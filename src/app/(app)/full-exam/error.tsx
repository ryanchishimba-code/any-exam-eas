"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ReportClientError } from "@/components/analytics/ReportClientError";
import { ROUTES } from "@/lib/routes";

export default function FullExamError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const retried = useRef(false);

  useEffect(() => {
    if (retried.current) return;
    retried.current = true;
    const t = window.setTimeout(() => {
      reset();
    }, 1200);
    return () => window.clearTimeout(t);
  }, [reset]);

  return (
    <div className="mx-auto max-w-lg space-y-4 px-6 py-16 text-center">
      <ReportClientError error={error} />
      <h1 className="text-xl font-semibold text-[var(--color-ink)]">Exam simulator unavailable</h1>
      <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
        We could not load the full exam simulator. This is usually a brief database connection blip —
        retrying automatically…
      </p>
      {process.env.NODE_ENV === "development" ? (
        <p className="text-xs text-rose-600">{error.message}</p>
      ) : null}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-full bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-white"
        >
          Try again
        </button>
        <Link
          href={ROUTES.questionBank}
          className="rounded-full border border-black/10 px-5 py-2.5 text-sm font-semibold text-[var(--color-ink)]"
        >
          Open question bank
        </Link>
      </div>
    </div>
  );
}

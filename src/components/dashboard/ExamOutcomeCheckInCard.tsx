"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { OutcomeChoiceButton } from "@/components/exam-outcome/OutcomeChoiceButton";
import { formatExamDateLong, todayIso } from "@/lib/edtech/exam-date-utils";
import {
  EXAM_OUTCOME,
  EXAM_OUTCOME_LABEL,
  EXAM_OUTCOME_SOURCE,
  type ExamOutcomeKind,
} from "@/lib/learning/exam-outcome/kinds";

type Choice = Extract<ExamOutcomeKind, "PASSED" | "FAILED" | "SKIPPED">;

/**
 * One-tap check-in after a saved exam date. Rendered only when the sitting is due,
 * so the card does not pop in after a client fetch.
 */
export function ExamOutcomeCheckInCard({
  fieldId,
  boardLabel,
  examDate,
}: {
  fieldId: string;
  boardLabel: string;
  examDate: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<ExamOutcomeKind | null>(null);
  const [reschedule, setReschedule] = useState(false);
  const [newExamDate, setNewExamDate] = useState("");
  const [today, setToday] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setToday(todayIso());
  }, []);

  async function save(outcome: ExamOutcomeKind, nextDate: string | null) {
    setError("");
    setPending(outcome);
    try {
      const res = await fetch("/api/exam-outcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: EXAM_OUTCOME_SOURCE.checkIn,
          fieldId,
          outcome,
          examDate,
          newExamDate: nextDate,
        }),
      });
      const payload = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(payload?.error || "Could not save that.");
      setDone(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that.");
      setPending(null);
    }
  }

  if (done) return null;

  const busy = pending != null;
  const dateLabel = formatExamDateLong(examDate);

  return (
    <section
      aria-labelledby="exam-outcome-check-in-heading"
      className="rounded-2xl border border-[var(--color-ink)]/15 bg-[var(--color-surface-elevated)] p-4 shadow-[var(--shadow-apple-sm)] sm:p-5"
    >
      <h2
        id="exam-outcome-check-in-heading"
        className="text-[20px] font-semibold tracking-[-0.03em] text-[var(--color-ink)]"
      >
        Did you pass?
      </h2>
      <p className="mt-1 text-[16px] leading-relaxed text-[var(--color-ink)]">
        {boardLabel} · {dateLabel}. This stays on your account.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <OutcomeChoiceButton
          disabled={busy}
          pending={pending === EXAM_OUTCOME.PASSED}
          onClick={() => void save(EXAM_OUTCOME.PASSED, null)}
        >
          {EXAM_OUTCOME_LABEL.PASSED}
        </OutcomeChoiceButton>
        <OutcomeChoiceButton
          disabled={busy}
          pending={pending === EXAM_OUTCOME.FAILED}
          onClick={() => void save(EXAM_OUTCOME.FAILED, null)}
        >
          {EXAM_OUTCOME_LABEL.FAILED}
        </OutcomeChoiceButton>
        <OutcomeChoiceButton
          pressed={reschedule}
          disabled={busy}
          onClick={() => {
            setError("");
            setReschedule(true);
          }}
        >
          {EXAM_OUTCOME_LABEL.RESCHEDULED}
        </OutcomeChoiceButton>
        <OutcomeChoiceButton
          disabled={busy}
          pending={pending === EXAM_OUTCOME.SKIPPED}
          onClick={() => void save(EXAM_OUTCOME.SKIPPED as Choice, null)}
        >
          {EXAM_OUTCOME_LABEL.SKIPPED}
        </OutcomeChoiceButton>
      </div>
      {reschedule ? (
        <form
          className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            if (!newExamDate) {
              setError("Choose the new exam date.");
              return;
            }
            void save(EXAM_OUTCOME.RESCHEDULED, newExamDate);
          }}
        >
          <label className="block text-[16px] font-medium text-[var(--color-ink)]" htmlFor="exam-outcome-new-date">
            New exam date
            <input
              id="exam-outcome-new-date"
              type="date"
              required
              value={newExamDate}
              min={today || undefined}
              onChange={(event) => setNewExamDate(event.target.value)}
              className="mt-1.5 block min-h-12 w-full rounded-xl border border-[var(--color-ink)]/25 bg-[var(--color-surface)] px-3 text-[16px] text-[var(--color-ink)]"
            />
          </label>
          <button
            type="submit"
            disabled={busy || !newExamDate}
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--color-accent)] px-5 text-[16px] font-semibold text-[var(--study-accent-on,#fff)] disabled:opacity-60"
          >
            {pending === EXAM_OUTCOME.RESCHEDULED ? "Saving…" : "Save date"}
          </button>
        </form>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-[16px] leading-relaxed text-[var(--color-ink)]">
          {error}
        </p>
      ) : null}
    </section>
  );
}

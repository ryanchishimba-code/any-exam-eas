"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { OutcomeChoiceButton } from "@/components/exam-outcome/OutcomeChoiceButton";
import { formatExamDateLong } from "@/lib/edtech/exam-date-utils";
import {
  EXAM_OUTCOME,
  EXAM_OUTCOME_LABEL,
  EXAM_OUTCOME_NOTE_MAX,
  EXAM_OUTCOME_SOURCE,
  type ExamOutcomeKind,
} from "@/lib/learning/exam-outcome/kinds";
import type { ExamOutcomeStatus } from "@/lib/learning/exam-outcome/types";

const RECORDABLE: ExamOutcomeKind[] = [
  EXAM_OUTCOME.PASSED,
  EXAM_OUTCOME.FAILED,
  EXAM_OUTCOME.RESCHEDULED,
];

/**
 * Anytime log on settings. The dashboard card stays hidden until a saved date has passed.
 */
export function SettingsExamOutcomeReport({ initial }: { initial: ExamOutcomeStatus }) {
  const router = useRouter();
  const [outcome, setOutcome] = useState<ExamOutcomeKind | null>(initial.latest?.outcome ?? null);
  const [examDate, setExamDate] = useState(initial.latest?.examDate ?? "");
  const [newExamDate, setNewExamDate] = useState("");
  const [notes, setNotes] = useState(initial.latest?.notes ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<ExamOutcomeKind | null>(initial.latest?.outcome ?? null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!outcome || outcome === EXAM_OUTCOME.SKIPPED) {
      setError("Choose how the exam went.");
      return;
    }
    if (outcome === EXAM_OUTCOME.RESCHEDULED && !newExamDate) {
      setError("Choose the new exam date.");
      return;
    }
    setError("");
    setPending(true);
    try {
      const res = await fetch("/api/exam-outcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: EXAM_OUTCOME_SOURCE.settings,
          fieldId: initial.fieldId,
          outcome,
          examDate: examDate.trim() ? examDate : null,
          newExamDate: outcome === EXAM_OUTCOME.RESCHEDULED ? newExamDate : null,
          notes,
        }),
      });
      const payload = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(payload?.error || "Could not save that.");
      setSaved(outcome);
      setNewExamDate("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-3xl border border-[var(--color-ink)]/15 bg-[var(--color-surface-elevated)] p-6 shadow-[var(--shadow-apple-sm)]">
      <h2 className="text-[20px] font-semibold tracking-[-0.03em] text-[var(--color-ink)]">Exam result</h2>
      <p className="mt-2 text-[16px] leading-relaxed text-[var(--color-ink)]">
        Record how {initial.boardLabel} went. This stays on your account.
      </p>
      {initial.examDate ? (
        <p className="mt-2 text-[16px] leading-relaxed text-[var(--color-ink)]">
          Saved exam date: {formatExamDateLong(initial.examDate)}.
        </p>
      ) : null}
      {saved ? (
        <p className="mt-2 text-[16px] leading-relaxed text-[var(--color-ink)]">
          Last saved: {EXAM_OUTCOME_LABEL[saved]}.
        </p>
      ) : null}
      <form className="mt-4 space-y-4" onSubmit={(event) => void onSubmit(event)}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {RECORDABLE.map((choice) => (
            <OutcomeChoiceButton
              key={choice}
              pressed={outcome === choice}
              disabled={pending}
              onClick={() => {
                setOutcome(choice);
                setError("");
              }}
            >
              {EXAM_OUTCOME_LABEL[choice]}
            </OutcomeChoiceButton>
          ))}
        </div>
        <label className="block text-[16px] font-medium text-[var(--color-ink)]" htmlFor="settings-exam-outcome-date">
          Exam date
          <input
            id="settings-exam-outcome-date"
            type="date"
            value={examDate}
            onChange={(event) => setExamDate(event.target.value)}
            className="mt-1.5 block min-h-12 w-full rounded-xl border border-[var(--color-ink)]/25 bg-[var(--color-surface)] px-3 text-[16px] text-[var(--color-ink)]"
          />
        </label>
        <p className="text-[16px] leading-relaxed text-[var(--color-ink)]">
          The day you sat. Leave it blank to use a saved date that has already passed.
        </p>
        {outcome === EXAM_OUTCOME.RESCHEDULED ? (
          <label className="block text-[16px] font-medium text-[var(--color-ink)]" htmlFor="settings-exam-outcome-new-date">
            New exam date
            <input
              id="settings-exam-outcome-new-date"
              type="date"
              required
              value={newExamDate}
              onChange={(event) => setNewExamDate(event.target.value)}
              className="mt-1.5 block min-h-12 w-full rounded-xl border border-[var(--color-ink)]/25 bg-[var(--color-surface)] px-3 text-[16px] text-[var(--color-ink)]"
            />
          </label>
        ) : null}
        <label className="block text-[16px] font-medium text-[var(--color-ink)]" htmlFor="settings-exam-outcome-notes">
          Note
          <textarea
            id="settings-exam-outcome-notes"
            value={notes}
            maxLength={EXAM_OUTCOME_NOTE_MAX}
            rows={3}
            onChange={(event) => setNotes(event.target.value)}
            className="mt-1.5 block min-h-12 w-full rounded-xl border border-[var(--color-ink)]/25 bg-[var(--color-surface)] px-3 py-2 text-[16px] leading-relaxed text-[var(--color-ink)]"
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[var(--color-accent)] px-5 text-[16px] font-semibold text-[var(--study-accent-on,#fff)] disabled:opacity-60 sm:w-auto"
        >
          {pending ? "Saving…" : "Save result"}
        </button>
      </form>
      {error ? (
        <p role="alert" className="mt-3 text-[16px] leading-relaxed text-[var(--color-ink)]">
          {error}
        </p>
      ) : null}
    </section>
  );
}

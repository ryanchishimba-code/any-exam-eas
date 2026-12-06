"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";

/** First and last name, asked once the first practice session is finished. */
export function SessionNamePrompt() {
  const { data, status, update } = useSession();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const missing = status === "authenticated" && !data?.user?.name?.trim() && !saved;
  if (!missing) return null;

  async function saveName(event: React.FormEvent) {
    event.preventDefault();
    const first = firstName.trim();
    const last = lastName.trim();
    if (!first || !last) {
      setError("Enter your first and last name.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName: first, lastName: last }),
      });
      const payload = (await response.json().catch(() => null)) as { error?: string; name?: string } | null;
      if (!response.ok) {
        setError(payload?.error ?? "Could not save your name. Try again.");
        setSaving(false);
        return;
      }
      const name = payload?.name ?? `${first} ${last}`;
      await update?.({ name });
      setSaved(true);
    } catch {
      setError("Could not save your name. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={saveName}
      className="mb-5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-left"
    >
      <p className="text-sm font-semibold text-[var(--color-ink)]">Add your name</p>
      <p className="mt-1 text-sm leading-relaxed text-[var(--color-ink-muted)]">
        We use it on your account. Your score is already saved.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold text-[var(--color-ink)]">
          First name
          <input
            name="given-name"
            autoComplete="given-name"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            className="apple-input mt-1"
            required
          />
        </label>
        <label className="block text-sm font-semibold text-[var(--color-ink)]">
          Last name
          <input
            name="family-name"
            autoComplete="family-name"
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            className="apple-input mt-1"
            required
          />
        </label>
      </div>
      {error ? (
        <p className="mt-2 text-sm text-[var(--color-danger,#b91c1c)]" role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={saving}
        className="mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-white"
      >
        {saving ? "Saving…" : "Save name"}
      </button>
    </form>
  );
}

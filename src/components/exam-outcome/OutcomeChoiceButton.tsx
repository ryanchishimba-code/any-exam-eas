import { cn } from "@/lib/utils";

const CHOICE_CLASS =
  "inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-[var(--color-ink)]/25 bg-[var(--color-surface-elevated)] px-3 text-center text-[16px] font-semibold leading-none text-[var(--color-ink)] transition active:scale-[0.98] disabled:opacity-60";

/** Large equal tap target used by the dashboard check-in and settings form. */
export function OutcomeChoiceButton({
  pressed = false,
  pending = false,
  disabled = false,
  onClick,
  children,
}: {
  pressed?: boolean;
  pending?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(CHOICE_CLASS, pressed && "border-[var(--color-accent)] bg-[var(--color-accent)]/10")}
    >
      {pending ? "Saving…" : children}
    </button>
  );
}

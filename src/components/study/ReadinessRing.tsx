/** Calm circular readiness gauge — accent arc on a soft track, score centered. */
import { PRACTICE_PROGRESS_LABEL } from "@/lib/site";

export function ReadinessRing({
  score,
  size = 104,
  label = PRACTICE_PROGRESS_LABEL,
  ariaLabel,
}: {
  /** Null hides the percent. A short sample is not a score. */
  score: number | null;
  size?: number;
  label?: string;
  ariaLabel?: string;
}) {
  const released = score != null && Number.isFinite(score);
  const clamped = released ? Math.max(0, Math.min(100, Math.round(score))) : 0;
  const stroke = Math.max(8, Math.round(size * 0.09));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const scoreSize = size >= 140 ? 36 : size >= 104 ? 28 : 22;
  const suffixSize = size >= 140 ? 15 : size >= 104 ? 13 : 11;
  const labelSize = size >= 140 ? 11 : size >= 104 ? 10 : 9;

  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={ariaLabel ?? (released ? `Practice progress ${clamped} percent` : "Practice score is not shown yet")}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="color-mix(in srgb, var(--color-border) 70%, transparent)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 800ms cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="font-bold leading-none tabular-nums tracking-[-0.045em] text-[var(--color-ink)]"
          style={{ fontSize: scoreSize }}
        >
          {released ? clamped : "—"}
          {released ? (
          <span
            className="font-semibold text-[var(--color-ink-muted)]"
            style={{ fontSize: suffixSize }}
          >
            %
          </span>
          ) : null}
        </span>
        {label ? (
          <span
            className="mt-1 max-w-[78%] text-balance text-center font-semibold uppercase leading-tight tracking-[0.08em] text-[var(--color-ink-muted)]"
            style={{ fontSize: labelSize }}
          >
            {label}
          </span>
        ) : null}
      </div>
    </div>
  );
}

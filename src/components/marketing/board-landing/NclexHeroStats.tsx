import { ClipboardList, MessageSquareText, ShieldCheck } from "lucide-react";
import { TRIAL_DAYS } from "@/lib/billing-config";

/** Three facts under the NCLEX hero. The question figure is the live bank, floored. */
export function NclexHeroStats({ questionLabel }: { questionLabel: string | null }) {
  return (
    <section className="nclex-hero-stats" aria-label="What the NCLEX trial includes">
      <ul>
        {questionLabel ? (
          <li>
            <ClipboardList aria-hidden="true" />
            <p>
              <strong>{questionLabel}</strong>
              <span>board-style questions</span>
            </p>
          </li>
        ) : null}
        <li>
          <MessageSquareText aria-hidden="true" />
          <p>
            <strong>Every choice</strong>
            <span>explained with a rationale</span>
          </p>
        </li>
        <li>
          <ShieldCheck aria-hidden="true" />
          <p>
            <strong>{TRIAL_DAYS} days free,</strong>
            <span>no card required</span>
          </p>
        </li>
      </ul>
    </section>
  );
}

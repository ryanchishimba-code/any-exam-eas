"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { trialStatusBarMessage, type TrialStatusBarModel } from "@/lib/trial/trial-status";
import { boardAccentPillClass } from "@/lib/marketing/board-accent";
import type { ExamSlug } from "@/types/edtech";

export function TrialStatusBar({
  model,
  examSlug,
  className,
}: {
  model: TrialStatusBarModel;
  examSlug?: ExamSlug | null;
  className?: string;
}) {
  const message = trialStatusBarMessage(model);
  const pillClass = examSlug ? boardAccentPillClass(examSlug) : "aee-board-pill";

  return (
    <div
      className={cn("trial-status-bar", model.urgent && "trial-status-bar--urgent", className)}
      data-trial-status=""
      role="status"
    >
      <div className="trial-status-bar__row">
        <p className="trial-status-bar__message">{message}</p>
        <Link href={model.upgradeHref} className={cn(pillClass, "trial-status-bar__upgrade")}>
          Upgrade — {model.monthlyLabel}/mo
        </Link>
      </div>
    </div>
  );
}

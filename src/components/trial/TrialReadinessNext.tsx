"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { TrialNextStepCard } from "@/components/trial/TrialNextStepCard";
import type { TrialNextStepModel } from "@/lib/trial/trial-next-step";

const SEEN_KEY = "aee.trialReadinessNext.v1";

/**
 * The first time a trial sees a released readiness score, and not on the
 * practice-set receipt (that screen already has the one primary action).
 */
export function TrialReadinessNext({
  model,
  scoreReleased,
}: {
  model: TrialNextStepModel | null;
  scoreReleased: boolean;
}) {
  const params = useSearchParams();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!model || !scoreReleased) return;
    if (params.get("session") === "ended") return;
    try {
      if (window.localStorage.getItem(SEEN_KEY) === "seen") return;
      window.localStorage.setItem(SEEN_KEY, "seen");
    } catch {
      // Private mode still shows the card this once.
    }
    setShow(true);
  }, [model, scoreReleased, params]);

  if (!show || !model) return null;
  return <TrialNextStepCard model={model} />;
}

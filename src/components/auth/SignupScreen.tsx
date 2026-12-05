"use client";

import { useEffect, useRef, useState } from "react";
import { track } from "@vercel/analytics";
import {
  VERCEL_FUNNEL_EVENTS,
  funnelPropsFromAttribution,
  trackVercelFunnel,
} from "@/lib/analytics/vercel-funnel";
import { mergeFirstTouch } from "@/lib/marketing/first-touch";
import { readClientFirstTouch } from "@/lib/marketing/first-touch-client";
import { AuthFocusLayout } from "@/components/auth/AuthFocusLayout";
import { SignupForm } from "@/components/SignupForm";
import {
  formatNclexSignupOfferLine,
  formatPublicTrialOfferLine,
  formatSignupAllBoardsOfferLine,
} from "@/lib/site";
import type { BillingInterval } from "@/lib/billing-config";
import type { SignupPlan } from "@/lib/validators/auth";
import type { SubscriptionTier } from "@/lib/subscription-tiers";
import type { ExamSlug } from "@/types/edtech";

export function SignupScreen({
  initialPlan,
  initialPromo,
  initialPassCode = "",
  initialInterval,
  initialTier,
  initialExam,
  arrivedFromDaily = false,
  utmSource,
  utmMedium,
  utmCampaign,
  termsNotice = "",
  nclexOfferLine = "",
}: {
  initialPlan: SignupPlan | "";
  initialPromo: string;
  initialPassCode?: string;
  initialInterval: BillingInterval;
  initialTier: SubscriptionTier;
  initialExam: ExamSlug | "";
  arrivedFromDaily?: boolean;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  termsNotice?: string;
  /** Server-rendered so the live question cap does not fall back to 100 in the browser. */
  nclexOfferLine?: string;
}) {
  const [plan, setPlan] = useState<SignupPlan>(initialPlan === "subscribe" ? "subscribe" : "trial");
  const trial = plan === "trial";
  const viewed = useRef(false);

  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    const touch = mergeFirstTouch(readClientFirstTouch(), {
      utmSource,
      utmMedium,
      utmCampaign,
    });
    trackVercelFunnel(VERCEL_FUNNEL_EVENTS.SIGNUP_VIEW, {
      plan: trial ? "trial" : "subscribe",
      ...funnelPropsFromAttribution(touch),
    });
  }, [trial, utmCampaign, utmMedium, utmSource]);

  useEffect(() => {
    if (!arrivedFromDaily) return;
    try {
      track("signup_from_daily", { board: initialExam || "unset" });
    } catch {
      /* non-blocking */
    }
  }, [arrivedFromDaily, initialExam]);

  return (
    <AuthFocusLayout
      title={trial ? "Start practicing now." : "Create your account."}
      detail={
        trial
          ? initialExam === "nclex"
            ? nclexOfferLine || formatNclexSignupOfferLine()
            : initialExam
              ? formatPublicTrialOfferLine()
              : formatSignupAllBoardsOfferLine()
          : "Create your account, then pay securely at checkout to unlock Pro."
      }
    >
      <SignupForm
        plan={plan}
        onPlanChange={setPlan}
        initialPromo={initialPromo}
        initialPassCode={initialPassCode}
        initialInterval={initialInterval}
        initialTier={initialTier}
        initialExam={initialExam}
        attribution={{ utmSource, utmMedium, utmCampaign }}
        termsNotice={termsNotice}
      />
    </AuthFocusLayout>
  );
}

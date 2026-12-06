import { sanitizeCallbackUrl } from "@/lib/client/auth-routes";
import { isExamSlug } from "@/lib/edtech/exams";
import { ROUTES } from "@/lib/routes";
import { isQuickBitePath } from "@/lib/quick-bites/boards";
import { isFirstPracticeSetPath } from "@/lib/study/first-ten-href";
import { isStudyFeedPath } from "@/lib/study-feed/catalog";

export type PostLoginSubscriptionStatus = {
  hasAccess?: boolean;
  hasAppAccess?: boolean;
  status?: string;
  reactivation?: {
    method: "checkout" | "update_payment";
    checkoutPath?: string;
    settingsPath?: string;
  } | null;
};

/** Pure routing logic — used after sign-in and in unit tests. */
export function resolvePostLoginDestination(
  callbackUrl: string,
  status: PostLoginSubscriptionStatus | null,
  examSlug: string | null | undefined
): string {
  const safe = sanitizeCallbackUrl(callbackUrl);

  if (safe.startsWith("/select-exam")) {
    return safe;
  }

  // The feed page owns its own paid-plan gate. Send the learner back there
  // instead of the dashboard or the reactivate screen.
  if (isStudyFeedPath(safe) || isQuickBitePath(safe)) {
    return safe;
  }

  // Only route to billing/reactivate when we have a definitive no-access response.
  if (status && !status.hasAccess && !status.hasAppAccess) {
    if (
      safe.startsWith("/checkout") ||
      safe.startsWith("/signup") ||
      safe.startsWith("/pricing") ||
      safe.startsWith("/settings")
    ) {
      return safe;
    }

    if (status?.reactivation?.method === "update_payment" && status.reactivation.settingsPath) {
      return status.reactivation.settingsPath;
    }

    if (status?.reactivation?.checkoutPath) {
      return status.reactivation.checkoutPath;
    }

    if (status?.status === "past_due") {
      return "/settings?billing=past_due";
    }

    return "/settings?reactivate=1";
  }

  // Signup with a known exam opens the first set even after the board is saved.
  // Other question-bank callbacks still land on the dashboard.
  if (isFirstPracticeSetPath(safe)) {
    return safe;
  }

  // A saved board is the account's exam. Later logins open that dashboard
  // instead of whichever board page, guide, or question-bank URL was open.
  if (examSlug && isExamSlug(examSlug)) {
    if (
      safe.startsWith("/checkout") ||
      safe.startsWith("/signup") ||
      safe.startsWith("/pricing") ||
      safe.startsWith("/settings") ||
      safe.startsWith(ROUTES.dashboard)
    ) {
      return safe;
    }
    return ROUTES.dashboard;
  }

  if (
    safe.startsWith("/study") ||
    safe.startsWith("/generate") ||
    safe.startsWith("/learn") ||
    safe.startsWith(ROUTES.dashboard) ||
    safe.startsWith("/study-hub") ||
    safe.startsWith(ROUTES.questionBank) ||
    safe.startsWith(ROUTES.analytics) ||
    safe.startsWith(ROUTES.fullExam)
  ) {
    if (safe.startsWith("/studygub") || safe.startsWith("/study-hub")) {
      return ROUTES.dashboard;
    }
    return safe;
  }

  // Default: dashboard (it redirects to select-exam if no exam is saved yet).
  return ROUTES.dashboard;
}

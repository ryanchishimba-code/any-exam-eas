import { redirect } from "next/navigation";
import { UsmleVideoQuickBites } from "@/components/quick-bites/UsmleVideoQuickBites";
import { VideoQuickBitesSection } from "@/components/quick-bites/VideoQuickBitesSection";
import { getCachedSession } from "@/lib/auth/session";
import {
  postTrialCheckoutHref,
  trialUpgradeCheckoutHref,
} from "@/lib/dashboard/upgrade-banner";
import { canPlayQuickBites, isLiveContentTrial } from "@/lib/quick-bites/access";
import { QUICK_BITE_BOARDS, type QuickBiteExam } from "@/lib/quick-bites/boards";
import { runPageDb } from "@/lib/page-access-error";
import { requireAppPage } from "@/lib/require-premium-page";
import { ROUTES } from "@/lib/routes";

/**
 * Standalone Quick Bites library. A live trial can play the fixed selection.
 * Signed-out visitors and expired trials keep the one free sample. Paid plans
 * play the library.
 */
export async function QuickBitesPage({
  exam,
  previewNote,
  initialVideoStepQuery = null,
  includeHeldVideos = false,
}: {
  exam: QuickBiteExam;
  previewNote?: string;
  initialVideoStepQuery?: string | null;
  includeHeldVideos?: boolean;
}) {
  const board = QUICK_BITE_BOARDS[exam];
  const session = await getCachedSession();
  if (!session?.user?.id) {
    redirect(`${ROUTES.auth.login}?callbackUrl=${encodeURIComponent(board.route)}`);
  }

  const access = await runPageDb(() => requireAppPage(board.route));

  const paidLibrary = canPlayQuickBites(access);
  const trialAccess = isLiveContentTrial(access);
  const upgradeHref =
    access.role === "free"
      ? postTrialCheckoutHref(board.route)
      : trialUpgradeCheckoutHref(board.route);

  return (
    <div className="dashboard-ui mx-auto w-full min-w-0 max-w-5xl">
      {previewNote ? (
        <p className="mb-3 text-[12px] leading-relaxed text-[var(--color-ink-muted)]">{previewNote}</p>
      ) : null}
      {exam === "usmle" ? (
        <UsmleVideoQuickBites
          initialQuery={initialVideoStepQuery}
          includeHeld={includeHeldVideos}
          canPlay={paidLibrary}
          trialAccess={trialAccess}
          upgradeHref={upgradeHref}
          upgradeLabel={access.role === "free" ? "Subscribe to watch" : "Upgrade to watch"}
        />
      ) : (
        <VideoQuickBitesSection
          series={board.series}
          titleAs="h1"
          canPlay={paidLibrary}
          trialAccess={trialAccess}
          upgradeHref={upgradeHref}
          upgradeLabel={access.role === "free" ? "Subscribe to watch" : "Upgrade to watch"}
        />
      )}
      <div className="mt-8">
        <VideoQuickBitesSection
          series="medmath"
          titleAs="h2"
          canPlay={paidLibrary}
          trialAccess={trialAccess}
          upgradeHref={upgradeHref}
          upgradeLabel={access.role === "free" ? "Subscribe to watch" : "Upgrade to watch"}
        />
      </div>
    </div>
  );
}

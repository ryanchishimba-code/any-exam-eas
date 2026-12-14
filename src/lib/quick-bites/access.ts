import type { UserAccess } from "@/lib/access-control";
import { isOpenQuickBite } from "@/lib/quick-bites/catalog";
import { isOpenFnpQuickBite } from "@/lib/quick-bites/fnp-catalog";
import { isOpenPanceQuickBite } from "@/lib/quick-bites/pance-catalog";
import { isOpenPtQuickBite } from "@/lib/quick-bites/pt-catalog";
import { isOpenPharmacyQuickBite } from "@/lib/quick-bites/pharmacy-catalog";
import { isTrialQuickBiteSlug, type QuickBiteLibraryId } from "@/lib/quick-bites/trial-library";

type QuickBiteAccess = Pick<UserAccess, "role" | "hasPremiumAccess" | "subscription">;

/** A 5-day no-card trial that is still running. Expired and signed-out callers are not this. */
export function isLiveContentTrial(access: QuickBiteAccess): boolean {
  return (
    access.role === "trial" &&
    access.hasPremiumAccess &&
    access.subscription.status === "trialing"
  );
}

function mayWatchLibraryEpisode(
  access: QuickBiteAccess,
  library: QuickBiteLibraryId,
  slug: string,
  openSample: boolean
): boolean {
  if (openSample) return true;
  if (canPlayQuickBites(access)) return true;
  return isLiveContentTrial(access) && isTrialQuickBiteSlug(library, slug);
}

/**
 * The full library is paid-only.
 * Trial and post-trial free members can see the posters, not those files.
 * Staff can play so the library can be reviewed.
 */
export function canPlayQuickBites(access: QuickBiteAccess): boolean {
  if (access.role === "staff") return true;
  return (
    access.role === "subscriber" &&
    access.hasPremiumAccess &&
    access.subscription.status === "active"
  );
}

/**
 * The nursing sample is playable without a paid plan.
 * Every other nursing episode stays on the paid check.
 * The media route serves that one sample with no session. This helper is for a signed-in caller.
 */
export function canPlayQuickBiteEpisode(access: QuickBiteAccess, slug: string): boolean {
  return mayWatchLibraryEpisode(access, "nursing", slug, isOpenQuickBite(slug));
}

export function canPlayFnpQuickBiteEpisode(access: QuickBiteAccess, slug: string): boolean {
  return mayWatchLibraryEpisode(access, "fnp", slug, isOpenFnpQuickBite(slug));
}

export function canPlayPanceQuickBiteEpisode(access: QuickBiteAccess, slug: string): boolean {
  return mayWatchLibraryEpisode(access, "pance", slug, isOpenPanceQuickBite(slug));
}

export function canPlayPtQuickBiteEpisode(access: QuickBiteAccess, slug: string): boolean {
  return mayWatchLibraryEpisode(access, "pt", slug, isOpenPtQuickBite(slug));
}

export function canPlayPharmacyQuickBiteEpisode(access: QuickBiteAccess, slug: string): boolean {
  return mayWatchLibraryEpisode(access, "pharmacy", slug, isOpenPharmacyQuickBite(slug));
}

export function canPlayUsmleQuickBiteEpisode(access: QuickBiteAccess, slug: string): boolean {
  return mayWatchLibraryEpisode(access, "usmle", slug, false);
}

export function canPlayMedmathEpisode(access: QuickBiteAccess, slug: string): boolean {
  return mayWatchLibraryEpisode(access, "medmath", slug, false);
}

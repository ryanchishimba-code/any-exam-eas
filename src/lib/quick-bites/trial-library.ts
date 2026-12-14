import { QUICK_BITE_EPISODES, OPEN_QUICK_BITE_SLUG, type QuickBiteEpisode } from "@/lib/quick-bites/catalog";
import { FNP_QUICK_BITE_EPISODES, OPEN_FNP_QUICK_BITE_SLUG } from "@/lib/quick-bites/fnp-catalog";
import { MEDMATH_EPISODES } from "@/lib/quick-bites/medmath-catalog";
import { OPEN_PANCE_QUICK_BITE_SLUG, PANCE_QUICK_BITE_EPISODES } from "@/lib/quick-bites/pance-catalog";
import { OPEN_PHARMACY_QUICK_BITE_SLUG, PHARMACY_QUICK_BITE_EPISODES } from "@/lib/quick-bites/pharmacy-catalog";
import { OPEN_PT_QUICK_BITE_SLUG, PT_QUICK_BITE_EPISODES } from "@/lib/quick-bites/pt-catalog";
import { USMLE_VIDEO_QUICK_BITE_EPISODES } from "@/lib/quick-bites/usmle-video-catalog";
import { trialUnlockedIds } from "@/lib/trial/content-slice";

export type QuickBiteLibraryId = "nursing" | "pharmacy" | "fnp" | "pance" | "pt" | "usmle" | "medmath";

const LIBRARIES: Record<QuickBiteLibraryId, { episodes: readonly QuickBiteEpisode[]; pinned: string | null }> = {
  nursing: { episodes: QUICK_BITE_EPISODES, pinned: OPEN_QUICK_BITE_SLUG },
  pharmacy: { episodes: PHARMACY_QUICK_BITE_EPISODES, pinned: OPEN_PHARMACY_QUICK_BITE_SLUG },
  fnp: { episodes: FNP_QUICK_BITE_EPISODES, pinned: OPEN_FNP_QUICK_BITE_SLUG },
  pance: { episodes: PANCE_QUICK_BITE_EPISODES, pinned: OPEN_PANCE_QUICK_BITE_SLUG },
  pt: { episodes: PT_QUICK_BITE_EPISODES, pinned: OPEN_PT_QUICK_BITE_SLUG },
  usmle: { episodes: USMLE_VIDEO_QUICK_BITE_EPISODES, pinned: null },
  medmath: { episodes: MEDMATH_EPISODES, pinned: null },
};

/** Live episodes in catalog display order. Held slots are not part of the trial slice. */
export function liveQuickBiteSlugs(library: QuickBiteLibraryId): string[] {
  return LIBRARIES[library].episodes.filter((episode) => episode.held !== true).map((episode) => episode.slug);
}

/** Deterministic trial set for one board. The pinned sample stays inside it. */
export function trialQuickBiteSlugs(library: QuickBiteLibraryId): readonly string[] {
  const { pinned } = LIBRARIES[library];
  return trialUnlockedIds(liveQuickBiteSlugs(library), pinned);
}

const TRIAL_SETS = new Map<QuickBiteLibraryId, ReadonlySet<string>>();

export function isTrialQuickBiteSlug(library: QuickBiteLibraryId, slug: string): boolean {
  let set = TRIAL_SETS.get(library);
  if (!set) {
    set = new Set(trialQuickBiteSlugs(library));
    TRIAL_SETS.set(library, set);
  }
  return set.has(slug);
}

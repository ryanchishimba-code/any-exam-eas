import { describe, expect, it } from "vitest";
import { OPEN_FNP_QUICK_BITE_SLUG } from "@/lib/quick-bites/fnp-catalog";
import { OPEN_QUICK_BITE_SLUG } from "@/lib/quick-bites/catalog";
import { OPEN_PANCE_QUICK_BITE_SLUG } from "@/lib/quick-bites/pance-catalog";
import { OPEN_PHARMACY_QUICK_BITE_SLUG } from "@/lib/quick-bites/pharmacy-catalog";
import { OPEN_PT_QUICK_BITE_SLUG } from "@/lib/quick-bites/pt-catalog";
import {
  isTrialQuickBiteSlug,
  liveQuickBiteSlugs,
  trialQuickBiteSlugs,
  type QuickBiteLibraryId,
} from "@/lib/quick-bites/trial-library";
import { trialSliceCount } from "@/lib/trial/content-slice";
import { canPlayMedmathEpisode, canPlayQuickBites, isLiveContentTrial } from "@/lib/quick-bites/access";
import type { UserAccess } from "@/lib/access-control";

function access(
  role: UserAccess["role"],
  status: UserAccess["subscription"]["status"],
  hasPremiumAccess = true
): Pick<UserAccess, "role" | "hasPremiumAccess" | "subscription"> {
  return { role, hasPremiumAccess, subscription: { status } as UserAccess["subscription"] };
}

const PINNED: Partial<Record<QuickBiteLibraryId, string>> = {
  nursing: OPEN_QUICK_BITE_SLUG,
  pharmacy: OPEN_PHARMACY_QUICK_BITE_SLUG,
  fnp: OPEN_FNP_QUICK_BITE_SLUG,
  pance: OPEN_PANCE_QUICK_BITE_SLUG,
  pt: OPEN_PT_QUICK_BITE_SLUG,
};

describe("trial Quick Bites selection", () => {
  it("unlocks ceil(30%) in display order and always keeps the fixed sample", () => {
    const libraries: QuickBiteLibraryId[] = ["nursing", "pharmacy", "fnp", "pance", "pt", "usmle", "medmath"];
    for (const library of libraries) {
      const live = liveQuickBiteSlugs(library);
      const unlocked = trialQuickBiteSlugs(library);
      expect(unlocked, library).toHaveLength(trialSliceCount(live.length));
      expect(new Set(unlocked).size).toBe(unlocked.length);
      const pinned = PINNED[library];
      if (pinned) {
        expect(live[0] === pinned || unlocked.includes(pinned), library).toBe(true);
        expect(unlocked, library).toContain(pinned);
      }
      const prefix = live.slice(0, unlocked.length);
      const replaced = unlocked.some((slug, index) => slug !== prefix[index]);
      if (!replaced) {
        expect(unlocked, library).toEqual(prefix);
      }
    }
  });

  it("does not open the selection for an expired trial or a signed-out style free account", () => {
    const trial = access("trial", "trialing", true);
    const expired = access("free", "trial_expired", false);
    const paid = access("subscriber", "active", true);
    expect(isLiveContentTrial(trial)).toBe(true);
    expect(isLiveContentTrial(expired)).toBe(false);
    expect(canPlayQuickBites(trial)).toBe(false);
    expect(canPlayQuickBites(paid)).toBe(true);
    expect(canPlayMedmathEpisode(trial, trialQuickBiteSlugs("medmath")[0]!)).toBe(true);
    expect(canPlayMedmathEpisode(trial, "quick-bites-medmath-ep03-biostats")).toBe(false);
    expect(canPlayMedmathEpisode(expired, trialQuickBiteSlugs("medmath")[0]!)).toBe(false);
    expect(isTrialQuickBiteSlug("pt", OPEN_PT_QUICK_BITE_SLUG)).toBe(true);
    expect(isTrialQuickBiteSlug("pt", "quick-bites-pt-ep24-research-evidence")).toBe(false);
  });
});

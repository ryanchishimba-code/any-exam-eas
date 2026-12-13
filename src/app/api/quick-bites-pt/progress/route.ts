import { PT_QUICK_BITE_EPISODES } from "@/lib/quick-bites/pt-catalog";
import {
  canReadPtQuickBiteProgress,
  quickBiteProgressListResponse,
} from "@/lib/quick-bites/progress-api";

export const runtime = "nodejs";

const SLUGS = PT_QUICK_BITE_EPISODES.filter((episode) => episode.held !== true).map(
  (episode) => episode.slug
);

export async function GET(request: Request) {
  return quickBiteProgressListResponse(request, {
    slugs: SLUGS,
    canRead: (access) => canReadPtQuickBiteProgress(access, SLUGS),
    lockedMessage: "Quick Bites: PT require a paid membership.",
  });
}

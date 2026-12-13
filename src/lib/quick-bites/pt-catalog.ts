/**
 * Quick Bites: PT for the NPTE-PT track only.
 * Posters are public; MP4 and VTT stay private under Blob.
 */

import type { QuickBiteEpisode } from "@/lib/quick-bites/catalog";
import { adjacentPlayableEpisode } from "@/lib/quick-bites/adjacent-playable";

export const PT_QUICK_BITES_MEDIA_VERSION = "v1-20261213";
export const PT_QUICK_BITES_MEDIA_VERSION_V2 = "v2-20261213";

type EpisodeSeed = {
  slug: string;
  number: number;
  title: string;
  duration: string;
  mediaVersion?: string;
};

const EPISODES: EpisodeSeed[] = [
  {
    slug: "quick-bites-pt-ep01-rotator-cuff",
    number: 1,
    title: "Rotator Cuff and Shoulder Tests",
    duration: "2:59",
  },
  {
    slug: "quick-bites-pt-ep02-acl",
    number: 2,
    title: "ACL Injury and Rehab",
    duration: "2:37",
    mediaVersion: PT_QUICK_BITES_MEDIA_VERSION_V2,
  },
  {
    slug: "quick-bites-pt-ep03-low-back-pain",
    number: 3,
    title: "Low Back Pain and Red Flags",
    duration: "3:00",
  },
  {
    slug: "quick-bites-pt-ep04-stroke-rehab",
    number: 4,
    title: "Stroke Rehab",
    duration: "3:03",
    mediaVersion: PT_QUICK_BITES_MEDIA_VERSION_V2,
  },
  {
    slug: "quick-bites-pt-ep05-sci-levels",
    number: 5,
    title: "Spinal Cord Injury Levels",
    duration: "3:21",
  },
  {
    slug: "quick-bites-pt-ep06-vitals-exercise-termination",
    number: 6,
    title: "Vitals and When to Stop Exercise",
    duration: "3:03",
    mediaVersion: PT_QUICK_BITES_MEDIA_VERSION_V2,
  },
  {
    slug: "quick-bites-pt-ep07-parkinson-disease",
    number: 7,
    title: "Parkinson Disease: Exercise and Cueing",
    duration: "2:46",
  },
  {
    slug: "quick-bites-pt-ep08-vestibular-bppv",
    number: 8,
    title: "Dizziness: BPPV and Vestibular Hypofunction",
    duration: "3:14",
  },
  {
    slug: "quick-bites-pt-ep09-neck-pain",
    number: 9,
    title: "Neck Pain: Screening and Treatment by Category",
    duration: "3:12",
  },
  {
    slug: "quick-bites-pt-ep10-hip-osteoarthritis",
    number: 10,
    title: "Hip Osteoarthritis",
    duration: "2:59",
  },
  {
    slug: "quick-bites-pt-ep11-copd-pulmonary-rehab",
    number: 11,
    title: "COPD and Pulmonary Rehabilitation",
    duration: "3:20",
  },
  {
    slug: "quick-bites-pt-ep12-pressure-injuries",
    number: 12,
    title: "Pressure Injuries: Stages and Repositioning",
    duration: "3:09",
  },
  {
    slug: "quick-bites-pt-ep13-concussion",
    number: 13,
    title: "Concussion: Examination and Exertional Testing",
    duration: "3:09",
  },
  {
    slug: "quick-bites-pt-ep14-knee-osteoarthritis",
    number: 14,
    title: "Knee Osteoarthritis: Exercise and Self-Management",
    duration: "2:49",
  },
  {
    slug: "quick-bites-pt-ep15-ankle-sprain",
    number: 15,
    title: "Lateral Ankle Sprain: Rules, Exam and Rehab",
    duration: "3:03",
  },
  {
    slug: "quick-bites-pt-ep16-cardiac-rehab",
    number: 16,
    title: "Cardiac Rehabilitation: Heart Attack and Heart Failure",
    duration: "2:54",
  },
  {
    slug: "quick-bites-pt-ep17-multiple-sclerosis",
    number: 17,
    title: "Multiple Sclerosis: Exercise and Fatigue",
    duration: "3:08",
  },
  {
    slug: "quick-bites-pt-ep18-peripheral-artery-disease",
    number: 18,
    title: "Peripheral Artery Disease: ABI and Exercise",
    duration: "3:11",
  },
  {
    slug: "quick-bites-pt-ep19-falls-prevention",
    number: 19,
    title: "Falls Prevention: Risk and Exercise",
    duration: "2:59",
    mediaVersion: PT_QUICK_BITES_MEDIA_VERSION_V2,
  },
  {
    slug: "quick-bites-pt-ep20-pediatrics",
    number: 20,
    title: "Pediatric PT: Torticollis and Early CP",
    duration: "3:18",
  },
  {
    slug: "quick-bites-pt-ep21-diabetes-foot-care",
    number: 21,
    title: "Diabetic Foot Ulcers: Offloading and Exercise",
    duration: "3:08",
  },
  {
    slug: "quick-bites-pt-ep22-lower-limb-amputation",
    number: 22,
    title: "Lower Limb Amputation: Rehab and Prosthetics",
    duration: "3:16",
  },
  {
    slug: "quick-bites-pt-ep23-safety-ethics",
    number: 23,
    title: "PT Practice: Supervision, Ethics and Infection Control",
    duration: "3:19",
  },
  {
    slug: "quick-bites-pt-ep24-research-evidence",
    number: 24,
    title: "Research Literacy: PEDro, CONSORT and MDC",
    duration: "3:09",
  },
];

export const PT_QUICK_BITE_EPISODES: QuickBiteEpisode[] = EPISODES.map((episode) => ({
  ...episode,
  group: "NPTE-PT",
  mediaVersion: episode.mediaVersion ?? PT_QUICK_BITES_MEDIA_VERSION,
}));

const BY_SLUG = new Map(PT_QUICK_BITE_EPISODES.map((episode) => [episode.slug, episode]));

export function getPtQuickBiteBySlug(slug: string): QuickBiteEpisode | undefined {
  return BY_SLUG.get(slug);
}

/** Public sample: Rotator Cuff and Shoulder Tests (trial + landing). Fixed, never rotating. */
export const OPEN_PT_QUICK_BITE_SLUG = "quick-bites-pt-ep01-rotator-cuff";

export function isOpenPtQuickBite(slug: string): boolean {
  return slug === OPEN_PT_QUICK_BITE_SLUG;
}

/** The sample plays without a paid plan. Every other PT episode stays on that check. */
export function isPtQuickBitePlayable(
  episode: QuickBiteEpisode,
  canPlayLibrary: boolean
): boolean {
  return episode.held !== true && (canPlayLibrary || isOpenPtQuickBite(episode.slug));
}

export function nextPlayablePtQuickBite(
  slug: string,
  canPlayLibrary: boolean
): QuickBiteEpisode | null {
  return adjacentPlayableEpisode(PT_QUICK_BITE_EPISODES, slug, "next", (episode) =>
    isPtQuickBitePlayable(episode, canPlayLibrary)
  );
}

export function previousPlayablePtQuickBite(
  slug: string,
  canPlayLibrary: boolean
): QuickBiteEpisode | null {
  return adjacentPlayableEpisode(PT_QUICK_BITE_EPISODES, slug, "previous", (episode) =>
    isPtQuickBitePlayable(episode, canPlayLibrary)
  );
}

function ptMediaFolder(slug: string): string {
  const version = BY_SLUG.get(slug)?.mediaVersion ?? PT_QUICK_BITES_MEDIA_VERSION;
  return `quick-bites-pt/${version}`;
}

export function ptQuickBiteVideoPath(slug: string): string {
  return `${ptMediaFolder(slug)}/${slug}-web.mp4`;
}

export function ptQuickBiteCaptionsPath(slug: string): string {
  return `${ptMediaFolder(slug)}/${slug}.vtt`;
}

export function ptQuickBitePoster(slug: string): { webp: string; jpg: string } {
  return {
    webp: `/quick-bites-pt/${slug}-poster.webp`,
    jpg: `/quick-bites-pt/${slug}-poster.jpg`,
  };
}

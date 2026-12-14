"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Lock, Play } from "lucide-react";
import { QuickBitesPlayer } from "@/components/quick-bites/QuickBitesPlayer";
import {
  QUICK_BITE_GROUPS,
  isQuickBiteEpisodePlayable,
  nextPlayableQuickBite,
  previousPlayableQuickBite,
  quickBitePoster,
  type QuickBiteEpisode,
} from "@/lib/quick-bites/catalog";
import {
  FNP_QUICK_BITE_EPISODES,
  fnpQuickBitePoster,
  isFnpQuickBitePlayable,
  nextPlayableFnpQuickBite,
  previousPlayableFnpQuickBite,
} from "@/lib/quick-bites/fnp-catalog";
import {
  PANCE_QUICK_BITE_EPISODES,
  isPanceQuickBitePlayable,
  nextPlayablePanceQuickBite,
  previousPlayablePanceQuickBite,
  panceQuickBitePoster,
} from "@/lib/quick-bites/pance-catalog";
import {
  USMLE_VIDEO_QUICK_BITE_EPISODES,
  isUsmleVideoQuickBitePlayable,
  nextPlayableUsmleVideoQuickBite,
  previousPlayableUsmleVideoQuickBite,
  usmleVideoQuickBitePoster,
} from "@/lib/quick-bites/usmle-video-catalog";
import {
  MEDMATH_EPISODES,
  isMedmathPlayable,
  medmathPoster,
  nextPlayableMedmath,
  previousPlayableMedmath,
} from "@/lib/quick-bites/medmath-catalog";
import {
  PT_QUICK_BITE_EPISODES,
  isPtQuickBitePlayable,
  nextPlayablePtQuickBite,
  previousPlayablePtQuickBite,
  ptQuickBitePoster,
} from "@/lib/quick-bites/pt-catalog";
import {
  PHARMACY_QUICK_BITE_EPISODES,
  isPharmacyQuickBitePlayable,
  nextPlayablePharmacyQuickBite,
  previousPlayablePharmacyQuickBite,
  pharmacyQuickBitePoster,
} from "@/lib/quick-bites/pharmacy-catalog";
import {
  isQuickBiteWatched,
  quickBiteListProgressPercent,
  useQuickBiteProgressMap,
  useQuickBiteResumeSnapshot,
  type QuickBiteProgressClient,
} from "@/lib/quick-bites/use-quick-bite-progress";
import { isTrialQuickBiteSlug, type QuickBiteLibraryId } from "@/lib/quick-bites/trial-library";
import { usmleVideoStepLabel } from "@/lib/quick-bites/usmle-video-catalog";
import { dbUi } from "@/lib/study/dashboard-ui";
import { cn } from "@/lib/utils";

type QuickBiteSeries = {
  id: string;
  headingId: string;
  title: string;
  subtitle: string;
  note: string | null;
  lockedMessage: string;
  groups: { title: string; episodes: QuickBiteEpisode[] }[];
  poster: (slug: string) => { webp: string; jpg: string };
  apiBase: string;
  includeCaptionsTrack: boolean;
  captionsNote: string;
  isPlayable: (episode: QuickBiteEpisode, canPlayLibrary: boolean) => boolean;
  nextEpisode: (slug: string, canPlayLibrary: boolean) => QuickBiteEpisode | null;
  previousEpisode: (slug: string, canPlayLibrary: boolean) => QuickBiteEpisode | null;
};

const NURSING_SERIES: QuickBiteSeries = {
  id: "video-quick-bites",
  headingId: "video-quick-bites-heading",
  title: "Video Quick Bites",
  subtitle: "Short chalkboard explainers for the nursing boards.",
  note: "Lab ranges vary by lab.",
  lockedMessage: "How the Nursing Boards Work is free. Paid members can watch every episode.",
  groups: QUICK_BITE_GROUPS,
  poster: quickBitePoster,
  apiBase: "/api/quick-bites",
  includeCaptionsTrack: true,
  captionsNote: "Captions are available from the player. They match the words already on screen.",
  isPlayable: isQuickBiteEpisodePlayable,
  nextEpisode: nextPlayableQuickBite,
  previousEpisode: previousPlayableQuickBite,
};

const PHARMACY_SERIES: QuickBiteSeries = {
  id: "video-quick-bites-pharmacy",
  headingId: "video-quick-bites-pharmacy-heading",
  title: "Quick Bites: Pharmacy",
  subtitle: "Short chalkboard explainers for the pharmacy boards.",
  note: null,
  lockedMessage:
    "Anticoagulants: Warfarin vs Heparins vs DOACs is free. Paid members can watch every other episode.",
  groups: [{ title: "", episodes: PHARMACY_QUICK_BITE_EPISODES }],
  poster: pharmacyQuickBitePoster,
  apiBase: "/api/quick-bites-pharmacy",
  includeCaptionsTrack: false,
  captionsNote: "Captions are already on the video.",
  isPlayable: isPharmacyQuickBitePlayable,
  nextEpisode: nextPlayablePharmacyQuickBite,
  previousEpisode: previousPlayablePharmacyQuickBite,
};

const FNP_SERIES: QuickBiteSeries = {
  id: "video-quick-bites-fnp",
  headingId: "video-quick-bites-fnp-heading",
  title: "Quick Bites: FNP",
  subtitle: "Short chalkboard explainers for the AANP FNP boards.",
  note: null,
  lockedMessage:
    "Diabetes from Diagnosis to Insulin is free. Paid members can watch every other episode.",
  groups: [{ title: "", episodes: FNP_QUICK_BITE_EPISODES }],
  poster: fnpQuickBitePoster,
  apiBase: "/api/quick-bites-fnp",
  includeCaptionsTrack: false,
  captionsNote: "Captions are burned into the video.",
  isPlayable: isFnpQuickBitePlayable,
  nextEpisode: nextPlayableFnpQuickBite,
  previousEpisode: previousPlayableFnpQuickBite,
};

const PANCE_SERIES: QuickBiteSeries = {
  id: "video-quick-bites-pance",
  headingId: "video-quick-bites-pance-heading",
  title: "Quick Bites: PANCE",
  subtitle: "Short chalkboard explainers for the PANCE boards.",
  note: null,
  lockedMessage:
    "Coronary Disease, Heart Failure and Shock is free. Paid members can watch every other episode.",
  groups: [{ title: "", episodes: PANCE_QUICK_BITE_EPISODES }],
  poster: panceQuickBitePoster,
  apiBase: "/api/quick-bites-pance",
  includeCaptionsTrack: false,
  captionsNote: "Captions are burned into the video.",
  isPlayable: isPanceQuickBitePlayable,
  nextEpisode: nextPlayablePanceQuickBite,
  previousEpisode: previousPlayablePanceQuickBite,
};

const USMLE_SERIES: QuickBiteSeries = {
  id: "video-quick-bites-usmle",
  headingId: "video-quick-bites-usmle-heading",
  title: "Quick Bites: USMLE",
  subtitle: "Short chalkboard explainers for the medical boards.",
  note: null,
  lockedMessage: "Paid members can watch every episode.",
  groups: [{ title: "", episodes: USMLE_VIDEO_QUICK_BITE_EPISODES }],
  poster: usmleVideoQuickBitePoster,
  apiBase: "/api/quick-bites-usmle",
  includeCaptionsTrack: false,
  captionsNote: "Captions are burned into the video.",
  isPlayable: isUsmleVideoQuickBitePlayable,
  nextEpisode: nextPlayableUsmleVideoQuickBite,
  previousEpisode: previousPlayableUsmleVideoQuickBite,
};

const PT_SERIES: QuickBiteSeries = {
  id: "video-quick-bites-pt",
  headingId: "video-quick-bites-pt-heading",
  title: "Quick Bites: PT",
  subtitle: "Short chalkboard explainers for the physical therapy boards.",
  note: null,
  lockedMessage:
    "Rotator Cuff and Shoulder Tests is free. Paid members can watch every other episode.",
  groups: [{ title: "", episodes: PT_QUICK_BITE_EPISODES }],
  poster: ptQuickBitePoster,
  apiBase: "/api/quick-bites-pt",
  includeCaptionsTrack: false,
  captionsNote: "Captions are burned into the video.",
  isPlayable: isPtQuickBitePlayable,
  nextEpisode: nextPlayablePtQuickBite,
  previousEpisode: previousPlayablePtQuickBite,
};

const MEDMATH_SERIES: QuickBiteSeries = {
  id: "video-quick-bites-medmath",
  headingId: "video-quick-bites-medmath-heading",
  title: "Medical Math",
  subtitle: "Dosing, drips, formulas, and the numbers that change a decision.",
  note: null,
  lockedMessage: "Paid members can watch every episode.",
  groups: [{ title: "", episodes: MEDMATH_EPISODES }],
  poster: medmathPoster,
  apiBase: "/api/quick-bites-medmath",
  includeCaptionsTrack: false,
  captionsNote: "Captions are burned into the video.",
  isPlayable: isMedmathPlayable,
  nextEpisode: nextPlayableMedmath,
  previousEpisode: previousPlayableMedmath,
};

function Poster({ poster }: { poster: { webp: string; jpg: string } }) {
  return (
    <picture>
      <source srcSet={poster.webp} type="image/webp" />
      <img
        src={poster.jpg}
        alt=""
        width={1280}
        height={720}
        loading="lazy"
        decoding="async"
        className="aspect-video h-auto w-full object-cover"
      />
    </picture>
  );
}

function EpisodeWatchBar({ percent }: { percent: number }) {
  if (percent <= 0) return null;
  return (
    <div
      className="h-1 w-full bg-[var(--color-border)]/60"
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${percent}% watched`}
    >
      <div
        className="h-full bg-[var(--color-accent)] transition-[width] duration-300"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function EpisodeMeta({
  episode,
  progress,
}: {
  episode: QuickBiteEpisode;
  progress?: QuickBiteProgressClient;
}) {
  const watched = isQuickBiteWatched(progress);
  const listPct = quickBiteListProgressPercent(progress);
  return (
    <span className="flex min-h-11 flex-col">
      <EpisodeWatchBar percent={listPct} />
      <span className="flex items-start gap-2 px-3 py-2.5">
        <span className="w-5 shrink-0 pt-0.5 text-[13px] font-semibold tabular-nums text-[var(--color-ink-muted)]">
          {episode.number}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 lg:flex-row lg:items-baseline lg:justify-between lg:gap-3">
          <span className="min-w-0 text-[13px] font-semibold leading-snug tracking-[-0.01em] text-[var(--color-ink)] lg:text-[14px]">
            {episode.examStep ? (
              <span className="mb-1 inline-flex rounded-full border border-[var(--color-accent)]/30 bg-[var(--color-accent)]/10 px-2 py-0.5 text-[10px] font-semibold tracking-[-0.01em] text-[var(--color-accent)]">
                {usmleVideoStepLabel(episode.examStep)}
              </span>
            ) : null}
            <span className="block">{episode.title}</span>
          </span>
          <span className="shrink-0 text-[11px] tabular-nums text-[var(--color-ink-muted)] lg:text-[12px]">
            {watched
              ? "Watched"
              : listPct > 0
                ? `${listPct}%`
                : episode.held
                  ? "Coming soon"
                  : episode.duration}
          </span>
        </span>
      </span>
    </span>
  );
}

/** True when most of the player is already on screen, so we should not move the page. */
export function isQuickBitesPlayerInView(node: HTMLElement): boolean {
  const rect = node.getBoundingClientRect();
  if (rect.height <= 0 || rect.width <= 0) return true;
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  if (viewportHeight <= 0) return true;
  const visibleHeight = Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0);
  return visibleHeight >= Math.min(rect.height, viewportHeight) * 0.6;
}

function nextVisible(
  episodes: QuickBiteEpisode[],
  slug: string | undefined,
  canPlayLibrary: boolean,
  isPlayable: (episode: QuickBiteEpisode, canPlayLibrary: boolean) => boolean,
  direction: "next" | "previous"
): QuickBiteEpisode | null {
  const index = episodes.findIndex((episode) => episode.slug === slug);
  if (index < 0) return null;
  const slice = direction === "next" ? episodes.slice(index + 1) : episodes.slice(0, index).reverse();
  return slice.find((episode) => isPlayable(episode, canPlayLibrary)) ?? null;
}

export function VideoQuickBitesSection({
  canPlay,
  upgradeHref,
  upgradeLabel,
  series = "nursing",
  titleAs = "h2",
  stepSlot,
  limitToSlugs,
  allowHeld = false,
  trialAccess = false,
}: {
  canPlay: boolean;
  upgradeHref: string;
  upgradeLabel: string;
  /** Live free trial. Unlocks the fixed selection. Signed-out and expired trials stay on the sample. */
  trialAccess?: boolean;
  series?: QuickBiteLibraryId;
  /** Standalone page uses h1. The old dashboard embed used h2. */
  titleAs?: "h1" | "h2";
  /** USMLE page only. Other boards omit this. */
  stepSlot?: ReactNode;
  /** When set, only these slugs stay in the library. An empty list is Coming soon. */
  limitToSlugs?: readonly string[];
  /** Staff review of episodes that stay hidden from students. */
  allowHeld?: boolean;
}) {
  const config =
    series === "pharmacy"
      ? PHARMACY_SERIES
      : series === "fnp"
        ? FNP_SERIES
        :     series === "pance"
          ? PANCE_SERIES
          : series === "usmle"
            ? USMLE_SERIES
            : series === "medmath"
              ? MEDMATH_SERIES
              : series === "pt"
                ? PT_SERIES
                : NURSING_SERIES;
  const TitleTag = titleAs;
  const playable = (episode: QuickBiteEpisode, can: boolean) => {
    if (episode.held && !allowHeld) return false;
    if (episode.held && allowHeld) return can;
    if (config.isPlayable(episode, can)) return true;
    return trialAccess && episode.held !== true && isTrialQuickBiteSlug(series, episode.slug);
  };
  const limited = limitToSlugs ? new Set(limitToSlugs) : null;
  const groups = limited
    ? config.groups
        .map((group) => ({
          ...group,
          episodes: group.episodes.filter((episode) => limited.has(episode.slug)),
        }))
        .filter((group) => group.episodes.length > 0)
    : config.groups;
  const visibleEpisodes = groups.flatMap((group) => group.episodes);
  const comingSoon = limited !== null && visibleEpisodes.length === 0;
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [session, setSession] = useState(0);
  const scrollRequest = useRef(false);
  const sectionRef = useRef<HTMLElement>(null);

  function playerInThisSection(): HTMLElement | null {
    return sectionRef.current?.querySelector<HTMLElement>("[data-quick-bites-player]") ?? null;
  }
  const active =
    visibleEpisodes.find((episode) => episode.slug === activeSlug && playable(episode, canPlay)) ??
    null;
  const nextEpisode = active
    ? nextVisible(visibleEpisodes, active.slug, canPlay, playable, "next")
    : null;
  const previousEpisode = active
    ? nextVisible(visibleEpisodes, active.slug, canPlay, playable, "previous")
    : null;
  const { progress, mergeProgress, progressLoaded } = useQuickBiteProgressMap({
    apiBase: config.apiBase,
    enabled: canPlay || trialAccess,
  });
  const { snapshot: resumeSnapshot, ready: resumeSnapshotReady } = useQuickBiteResumeSnapshot(
    active ? `${session}:${active.slug}` : "",
    active?.slug ?? "",
    progress,
    progressLoaded
  );

  function selectFromLibrary(slug: string) {
    const player = playerInThisSection();
    // One smooth scroll only when this section's player is actually off-screen.
    // Do not use getElementById: every board page also renders Medical Math,
    // and a duplicate player id would scroll back to the first section.
    scrollRequest.current = !!player && !isQuickBitesPlayerInView(player);
    setActiveSlug(slug);
    setSession((current) => current + 1);
  }

  function selectNext() {
    if (!nextEpisode) return;
    scrollRequest.current = false;
    setActiveSlug(nextEpisode.slug);
    setSession((current) => current + 1);
  }

  function selectPrevious() {
    if (!previousEpisode) return;
    scrollRequest.current = false;
    setActiveSlug(previousEpisode.slug);
    setSession((current) => current + 1);
  }

  useLayoutEffect(() => {
    if (!scrollRequest.current) return;
    scrollRequest.current = false;
    const player = playerInThisSection();
    if (!player || isQuickBitesPlayerInView(player)) return;
    try {
      player.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch {
      // jsdom may not implement scrolling.
    }
  }, [session]);

  return (
    <section
      ref={sectionRef}
      id={config.id}
      aria-labelledby={config.headingId}
      className={cn(
        dbUi.surface,
        "scroll-mt-28 space-y-5 p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] [overflow-anchor:none] sm:p-6 lg:pb-6"
      )}
      style={{ overflowAnchor: "none" }}
    >
      <div className="space-y-2">
        <p className={dbUi.eyebrow}>Quick Bites by AnyExamEasy</p>
        <TitleTag
          id={config.headingId}
          className="text-[22px] font-semibold tracking-[-0.03em] text-[var(--color-ink)] sm:text-[26px]"
        >
          {config.title}
        </TitleTag>
        <p className={dbUi.subtitle}>{config.subtitle}</p>
        {stepSlot}
        {config.note ? (
          <p className="text-[12px] leading-relaxed text-[var(--color-ink-muted)]">{config.note}</p>
        ) : null}
      </div>

      {canPlay ? (
        <p className="text-[13px] text-[var(--color-ink-muted)]">Choose an episode to play.</p>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[14px] leading-relaxed text-[var(--color-ink)]">
            {trialAccess
              ? "A selection of Quick Bites is included with your trial. Upgrade to watch every episode."
              : config.lockedMessage}
          </p>
          <Link href={upgradeHref} className={cn(dbUi.primaryBtn, "min-h-11 w-full sm:w-auto")}>
            {upgradeLabel}
          </Link>
        </div>
      )}

      {comingSoon ? (
        <div className="rounded-2xl border border-[var(--db-line,var(--color-border))]/80 bg-[var(--color-surface)] px-6 py-12 text-center">
          <p className="text-[16px] font-semibold tracking-[-0.02em] text-[var(--color-ink)]">Coming soon</p>
          <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-[var(--color-ink-muted)]">
            Episodes for this step are not in the library yet.
          </p>
        </div>
      ) : (
      <div
        id="quick-bites-layout"
        className="grid grid-cols-1 items-start gap-4 [grid-template-areas:'player'_'library'_'quiz'] [overflow-anchor:none] lg:grid-cols-[minmax(0,1.55fr)_minmax(220px,0.8fr)] lg:gap-x-6 lg:[grid-template-areas:'player_library'_'quiz_library']"
        style={{ overflowAnchor: "none" }}
      >
        <QuickBitesPlayer
          episode={active}
          onClose={() => setActiveSlug(null)}
          onNext={nextEpisode ? selectNext : undefined}
          onPrevious={previousEpisode ? selectPrevious : undefined}
          playbackNonce={session}
          apiBase={config.apiBase}
          poster={active ? config.poster(active.slug) : undefined}
          includeCaptionsTrack={config.includeCaptionsTrack}
          captionsNote={config.captionsNote}
          resumeSnapshot={resumeSnapshot}
          resumeSnapshotReady={resumeSnapshotReady}
          onProgressSaved={mergeProgress}
          library={
            <div
              id="quick-bites-library"
              className="min-h-0 min-w-0 [grid-area:library] [overflow-anchor:none] max-lg:overflow-x-auto lg:sticky lg:top-[calc(var(--nav-height)+1rem)] lg:max-h-[calc(100dvh-var(--nav-height)-2rem)] lg:self-start lg:overflow-y-auto lg:pr-1"
              style={{ overflowAnchor: "none" }}
            >
              <div className="flex w-max items-start gap-3 lg:block lg:w-auto lg:space-y-6">
                {groups.map((group) => (
                  <div key={group.title || config.id} className="flex gap-3 lg:block">
                    {group.title ? (
                      <h3 className="sr-only text-[13px] font-semibold tracking-[-0.01em] text-[var(--color-ink)] lg:not-sr-only lg:mb-2.5">
                        {group.title}
                      </h3>
                    ) : null}
                    <ul className="flex gap-3 lg:grid lg:grid-cols-1">
                      {group.episodes.map((episode) => {
                        const episodeProgress = progress[episode.slug];
                        return (
                        <li key={episode.slug} className="w-36 shrink-0 lg:w-auto">
                          {playable(episode, canPlay) ? (
                            <button
                              type="button"
                              aria-pressed={active?.slug === episode.slug}
                              aria-label={`Play ${episode.number}. ${episode.title}`}
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={() => selectFromLibrary(episode.slug)}
                              className="flex min-h-11 w-full flex-col overflow-hidden rounded-2xl border border-[var(--db-line,var(--color-border))]/80 bg-[var(--color-surface)] text-left transition hover:border-[var(--color-accent)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2"
                            >
                              <span className="relative block">
                                <Poster poster={config.poster(episode.slug)} />
                                <span className="absolute bottom-2 left-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-black/70 text-white">
                                  <Play className="h-4 w-4" aria-hidden />
                                </span>
                              </span>
                              <EpisodeMeta episode={episode} progress={episodeProgress} />
                            </button>
                          ) : (
                            <figure className="overflow-hidden rounded-2xl border border-[var(--db-line,var(--color-border))]/80 bg-[var(--color-surface)]">
                              <div className="relative">
                                <Poster poster={config.poster(episode.slug)} />
                                {canPlay ? null : (
                                  <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                                    <span className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-black/70 text-white">
                                      <Lock className="h-4 w-4" aria-hidden />
                                      <span className="sr-only">Locked</span>
                                    </span>
                                  </div>
                                )}
                              </div>
                              <figcaption>
                                <EpisodeMeta episode={episode} progress={episodeProgress} />
                              </figcaption>
                            </figure>
                          )}
                        </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          }
        />
      </div>
      )}
    </section>
  );
}

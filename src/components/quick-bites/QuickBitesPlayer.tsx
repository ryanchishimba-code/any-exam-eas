"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { QuickBitesNextVideoButton, QuickBitesQuiz } from "@/components/quick-bites/QuickBitesQuiz";
import { VideoPictureInPictureButton } from "@/components/media/VideoPictureInPictureButton";
import {
  getQuickBiteBySlug,
  quickBitePoster,
  type QuickBiteEpisode,
} from "@/lib/quick-bites/catalog";
import { parseVideoTimestamp } from "@/lib/quick-bites/timestamp";
import {
  scheduleQuickBiteResumeSeek,
  useQuickBiteProgressReporter,
  type QuickBiteProgressClient,
  type QuickBiteResumeSnapshot,
} from "@/lib/quick-bites/use-quick-bite-progress";
import { useVideoPictureInPicture } from "@/lib/media/use-video-picture-in-picture";
import { dbUi } from "@/lib/study/dashboard-ui";
import { cn } from "@/lib/utils";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; videoUrl: string; captionsUrl?: string }
  | { status: "locked" }
  | { status: "failed" };

export function QuickBitesPlayer({
  episode,
  onClose,
  onNext,
  onPrevious,
  playbackNonce = 0,
  library,
  apiBase = "/api/quick-bites",
  poster: posterOverride,
  includeCaptionsTrack = true,
  captionsNote = "Captions are available from the player. They match the words already on screen.",
  resumeSnapshot = { playbackPositionSec: 0, completed: false },
  resumeSnapshotReady = false,
  onProgressSaved,
}: {
  episode: QuickBiteEpisode | null;
  onClose: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
  /** Changes when the student picks an episode. Resets the quiz without remounting the page. */
  playbackNonce?: number;
  library?: ReactNode;
  apiBase?: string;
  poster?: { webp: string; jpg: string };
  includeCaptionsTrack?: boolean;
  captionsNote?: string;
  resumeSnapshot?: QuickBiteResumeSnapshot;
  resumeSnapshotReady?: boolean;
  onProgressSaved?: (slug: string, row: QuickBiteProgressClient) => void;
}) {
  const slug = episode ? (getQuickBiteBySlug(episode.slug) ?? episode).slug : "";
  const [media, setMedia] = useState<{ slug: string; state: LoadState }>({
    slug: "",
    state: { status: "loading" },
  });
  const state: LoadState = media.slug === slug ? media.state : { status: "loading" };
  const identity = `${episode?.slug ?? ""}:${playbackNonce}`;
  const [quizSession, setQuizSession] = useState({ id: identity, open: false });
  const quizOpen = quizSession.id === identity && quizSession.open;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(null);
  const bindVideoRef = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node;
    setVideoElement(node);
  }, []);
  const playbackStartToken = useRef("");
  const suppressProgressFlushRef = useRef(false);
  const resumeSeekCompletedRef = useRef(false);
  const scrollLock = useRef<number | null>(null);
  const [captionsOn, setCaptionsOn] = useState(false);

  function holdScroll() {
    scrollLock.current = window.scrollY;
  }

  useLayoutEffect(() => {
    const y = scrollLock.current;
    if (y == null) return;
    const restore = () => {
      if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
    };
    restore();
    const frame = requestAnimationFrame(restore);
    const timer = window.setTimeout(() => {
      restore();
      scrollLock.current = null;
    }, 60);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [quizOpen]);
  const known = episode ? (getQuickBiteBySlug(episode.slug) ?? episode) : null;
  const poster = known ? (posterOverride ?? quickBitePoster(known.slug)) : null;
  const pipMetadata =
    known && poster
      ? { title: `${known.number}. ${known.title}`, artworkUrl: poster.webp }
      : null;

  const { flushProgress } = useQuickBiteProgressReporter({
    slug,
    apiBase,
    enabled: state.status === "ready" && Boolean(known),
    videoRef,
    videoElement,
    suppressProgressFlushRef,
    resumeSeekCompletedRef,
    onSaved: onProgressSaved,
  });

  const goNextVideo = useCallback(() => {
    if (!onNext) return;
    flushProgress();
    onNext();
  }, [flushProgress, onNext]);

  const goPreviousVideo = useCallback(() => {
    if (!onPrevious) return;
    flushProgress();
    onPrevious();
  }, [flushProgress, onPrevious]);

  const { pipSupported, enterPictureInPicture } = useVideoPictureInPicture({
    video: videoElement,
    metadata: pipMetadata,
    enabled: state.status === "ready" && Boolean(known),
    onNextTrack: onNext ? goNextVideo : null,
    onPreviousTrack: onPrevious ? goPreviousVideo : null,
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    for (const track of Array.from(video.textTracks)) {
      track.mode = captionsOn ? "showing" : "disabled";
    }
  }, [captionsOn, state.status, known?.slug]);

  function rewatch(timestamp: string) {
    const video = videoRef.current;
    const seconds = parseVideoTimestamp(timestamp);
    if (!video || seconds == null) return;
    const seek = () => {
      try {
        video.currentTime = seconds;
      } catch {
        // jsdom media elements may reject seeking.
      }
    };
    seek();
    if (video.readyState < 1) {
      video.addEventListener("loadedmetadata", seek, { once: true });
    }
  }

  useEffect(() => {
    setCaptionsOn(false);
    setVideoElement(null);
    resumeSeekCompletedRef.current = false;
  }, [slug, playbackNonce]);

  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    let active = true;

    fetch(`${apiBase}/${slug}/media`, { signal: controller.signal })
      .then(async (response) => {
        if (!active) return;
        if (response.status === 401 || response.status === 403) {
          setMedia({ slug, state: { status: "locked" } });
          return;
        }
        if (!response.ok) {
          setMedia({ slug, state: { status: "failed" } });
          return;
        }
        const body = (await response.json()) as { videoUrl?: string; captionsUrl?: string };
        if (!active) return;
        if (!body.videoUrl) {
          setMedia({ slug, state: { status: "failed" } });
          return;
        }
        setMedia({
          slug,
          state: {
            status: "ready",
            videoUrl: body.videoUrl,
            captionsUrl: body.captionsUrl,
          },
        });
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setMedia({ slug, state: { status: "failed" } });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [apiBase, slug]);

  useEffect(() => {
    if (!known || state.status !== "ready" || !videoElement || !resumeSnapshotReady) return;
    const video = videoElement;
    const token = `${known.slug}:${playbackNonce}:${resumeSnapshot.playbackPositionSec}:${resumeSnapshot.completed}`;
    if (playbackStartToken.current === token) return;

    resumeSeekCompletedRef.current = false;

    const startPlayback = () => {
      if (playbackStartToken.current === token) return;
      playbackStartToken.current = token;
      resumeSeekCompletedRef.current = true;
      try {
        const pending = video.play?.();
        if (pending && typeof pending.catch === "function") pending.catch(() => {});
      } catch {
        // Autoplay can be blocked. The controls stay available.
      }
    };

    return scheduleQuickBiteResumeSeek(video, resumeSnapshot, startPlayback, {
      suppressProgressFlush: suppressProgressFlushRef,
    });
  }, [
    known,
    playbackNonce,
    resumeSnapshot,
    resumeSnapshotReady,
    state.status,
    videoElement,
  ]);

  return (
    <div className="contents">
      <div
        id="quick-bites-player"
        data-quick-bites-player=""
        className="scroll-mt-[calc(var(--nav-height)+1rem)] [grid-area:player] [overflow-anchor:none]"
        style={{ overflowAnchor: "none" }}
      >
        <div className="flex min-h-[4.5rem] scroll-mt-[calc(var(--nav-height)+0.5rem)] items-start justify-between gap-3">
          {known ? (
            <>
              <div className="min-w-0 pt-0.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-ink-muted)]">
                  Now playing
                </p>
                <h3 className="line-clamp-2 text-[18px] font-semibold leading-snug tracking-[-0.02em] text-[var(--color-ink)]">
                  {known.number}. {known.title}
                </h3>
              </div>
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                {pipSupported ? (
                  <VideoPictureInPictureButton
                    visible
                    onEnter={enterPictureInPicture}
                  />
                ) : null}
                {includeCaptionsTrack && state.status === "ready" && state.captionsUrl ? (
                  <button
                    type="button"
                    aria-pressed={captionsOn}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setCaptionsOn((current) => !current)}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--color-border)] px-3 text-[13px] font-semibold text-[var(--color-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
                  >
                    {captionsOn ? "Captions off" : "Captions on"}
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-expanded={quizOpen}
                  aria-controls="quick-bites-quiz-panel"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    holdScroll();
                    setQuizSession({ id: identity, open: !quizOpen });
                  }}
                  className={cn(quizOpen ? dbUi.ghostBtn : dbUi.primaryBtn, "min-h-11 px-3 sm:px-4")}
                >
                  {quizOpen ? "Close quiz" : "Take the quiz"}
                </button>
                {onNext && !quizOpen ? (
                  <QuickBitesNextVideoButton onClick={goNextVideo} />
                ) : null}
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={onClose}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border)] text-[var(--color-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
                >
                  <X className="h-4 w-4" aria-hidden />
                  <span className="sr-only">Close player</span>
                </button>
              </div>
            </>
          ) : (
            <p className="text-[14px] text-[var(--color-ink-muted)]">Nothing playing yet.</p>
          )}
        </div>

        <div
          className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#14120f] shadow-[var(--shadow-apple-md)]"
          onPointerDown={() => {
            videoRef.current?.focus({ preventScroll: true });
          }}
        >
          {known && poster && state.status === "ready" ? (
            <video
              key={known.slug}
              ref={bindVideoRef}
              controls
              preload="metadata"
              playsInline
              tabIndex={0}
              poster={poster.webp}
              width={1920}
              height={1080}
              src={state.videoUrl}
              aria-label={`${known.title} video`}
              className="absolute inset-0 h-full w-full bg-black object-contain"
            >
              {includeCaptionsTrack && state.captionsUrl ? (
                <track kind="captions" src={state.captionsUrl} srcLang="en" label="English" default />
              ) : null}
            </video>
          ) : (
            <div className="absolute inset-0">
              {poster ? (
                <picture>
                  <source srcSet={poster.webp} type="image/webp" />
                  <img
                    src={poster.jpg}
                    alt=""
                    width={1280}
                    height={720}
                    className="h-full w-full object-cover"
                  />
                </picture>
              ) : null}
              <p className="absolute inset-x-0 bottom-0 bg-black/55 px-4 py-3 text-[13px] text-white">
                {!known
                  ? "Your episode plays here."
                  : state.status === "loading"
                    ? "Preparing your episode..."
                    : state.status === "locked"
                      ? "This episode is part of a paid membership."
                      : "This episode did not load. Close it and try again."}
              </p>
            </div>
          )}
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-[var(--color-ink-muted)]">
          {known
            ? includeCaptionsTrack && state.status === "ready" && state.captionsUrl
              ? "Use Captions on/off above, or the CC control in the player."
              : captionsNote
            : "\u00a0"}
        </p>
      </div>

      {library}

      <div
        id="quick-bites-quiz-panel"
        data-state={quizOpen ? "open" : "closed"}
        className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] [grid-area:quiz] [overflow-anchor:none]"
        style={{ overflowAnchor: "none" }}
      >
        <div className="p-4 sm:p-5">
          {known && quizOpen ? (
            <QuickBitesQuiz slug={known.slug} apiBase={apiBase} onRewatch={rewatch} onNext={onNext ? goNextVideo : undefined} />
          ) : (
            <p className="text-[13px] leading-relaxed text-[var(--color-ink-muted)]">
              {known
                ? "The quiz stays in this panel so the video can keep playing."
                : "Choose an episode. Questions stay closed until you take the quiz."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

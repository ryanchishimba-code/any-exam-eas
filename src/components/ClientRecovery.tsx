"use client";

import { useEffect } from "react";
import {
  hardReloadAfterStaleChunk,
  isStaleChunkError,
  RELOAD_KEY,
} from "@/lib/client/stale-chunk-recovery";

/** Reload once when a stale JS chunk fails after deploy (common post-release client crash). */
export function ClientRecovery() {
  useEffect(() => {
    // Successful mount — allow a future deploy recovery in this tab.
    try {
      sessionStorage.removeItem(RELOAD_KEY);
    } catch {
      /* private mode */
    }

    // Drop one-shot cache-bust query from hardReloadAfterStaleChunk.
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has("_aee_r")) {
        url.searchParams.delete("_aee_r");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      }
    } catch {
      /* ignore */
    }

    // A navigation aborts in-flight chunks. Reloading immediately cancels the
    // page the visitor just opened. Wait, and skip the reload if we are leaving.
    let leaving = false;
    let reloadTimer = 0;
    const onLeave = () => {
      leaving = true;
      window.clearTimeout(reloadTimer);
    };

    function maybeReload(reason: string) {
      if (leaving || !isStaleChunkError(reason)) return;
      if (sessionStorage.getItem(RELOAD_KEY)) return;
      window.clearTimeout(reloadTimer);
      reloadTimer = window.setTimeout(() => {
        if (leaving) return;
        try {
          if (sessionStorage.getItem(RELOAD_KEY)) return;
          sessionStorage.setItem(RELOAD_KEY, "1");
        } catch {
          return;
        }
        void hardReloadAfterStaleChunk();
      }, 400);
    }

    const onError = (event: ErrorEvent) => {
      maybeReload(event.message ?? "");
    };

    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const message =
        reason instanceof Error
          ? reason.message
          : typeof reason === "string"
            ? reason
            : "";
      maybeReload(message);
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      leaving = true;
      window.clearTimeout(reloadTimer);
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, []);

  return null;
}

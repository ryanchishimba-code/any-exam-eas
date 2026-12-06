"use client";

import { sanitizeClientError } from "@/lib/analytics/client-error-sanitize";

const STORAGE_KEY = "aee:client-err";
const MAX_REPORTS = 5;
const WINDOW_MS = 10 * 60 * 1000;

type RecentReport = { at: number; key: string };

/** Send a sanitized client error. Rate-limited in this tab. Never throws. */
export function reportClientError(error: { name?: string; message?: string; digest?: string }): void {
  if (typeof window === "undefined") return;
  try {
    const payload = sanitizeClientError({
      name: error.name,
      message: error.message,
      digest: error.digest,
      path: window.location.pathname,
    });
    const key = `${payload.name}|${payload.digest ?? ""}|${payload.path}|${payload.message}`;
    const now = Date.now();
    let recent: RecentReport[] = [];
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as RecentReport[]) : [];
      recent = Array.isArray(parsed) ? parsed.filter((row) => now - row.at < WINDOW_MS) : [];
    } catch {
      recent = [];
    }
    if (recent.length >= MAX_REPORTS || recent.some((row) => row.key === key)) return;
    recent.push({ at: now, key });
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(recent.slice(-MAX_REPORTS)));
    } catch {
      /* private mode still sends this one report */
    }
    void fetch("/api/analytics/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      keepalive: true,
      body: JSON.stringify(payload),
    });
  } catch {
    /* an error boundary must not throw while reporting */
  }
}

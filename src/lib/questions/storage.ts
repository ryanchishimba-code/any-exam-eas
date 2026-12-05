import type { StudyQuestion, StudySessionState } from "./types";

const PREFIX = "aee-study-v1";

/** Question-bank query key for the in-progress sitting. Back restores this id. */
export const STUDY_SESSION_QUERY = "session";

/**
 * Put the sitting id on the question-bank URL without a navigation.
 * The page can reload the local copy after a same-tab link and Back.
 */
export function pinStudySessionInUrl(sessionId: string): void {
  if (typeof window === "undefined" || !sessionId) return;
  try {
    const url = new URL(window.location.href);
    if (url.pathname !== "/question-bank") return;
    if (url.searchParams.get(STUDY_SESSION_QUERY) === sessionId) return;
    url.searchParams.set(STUDY_SESSION_QUERY, sessionId);
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", next);
  } catch {
    /* ignore */
  }
}

export function persistSessionLocally(
  session: StudySessionState,
  questions: StudyQuestion[]
): void {
  if (typeof window === "undefined") return;
  try {
    const key = `${PREFIX}:${session.sessionId}`;
    window.localStorage.setItem(
      key,
      JSON.stringify({ session, questions, savedAt: Date.now() })
    );
  } catch {
    /* quota or private mode */
  }
}

export function loadSessionLocally(
  sessionId: string
): { session: StudySessionState; questions: StudyQuestion[] } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${PREFIX}:${sessionId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      session: StudySessionState;
      questions: StudyQuestion[];
    };
    return parsed;
  } catch {
    return null;
  }
}

/** Drop the pinned sitting so an explicit exit stays on the setup screen. */
export function clearPinnedStudySession(sessionId?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    const pinned = url.searchParams.get(STUDY_SESSION_QUERY);
    const id = sessionId || pinned;
    if (id) clearSessionLocally(id);
    if (pinned && pinned !== id) clearSessionLocally(pinned);
    if (url.pathname === "/question-bank" && pinned) {
      url.searchParams.delete(STUDY_SESSION_QUERY);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  } catch {
    /* ignore */
  }
}

export function clearSessionLocally(sessionId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(`${PREFIX}:${sessionId}`);
  } catch {
    /* ignore */
  }
}

/** Drop all persisted study sessions — call on exam switch or sign-out. */
export function clearAllStudySessionsLocally(): void {
  if (typeof window === "undefined") return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(`${PREFIX}:`)) keys.push(key);
    }
    for (const key of keys) {
      window.localStorage.removeItem(key);
    }
  } catch {
    /* ignore */
  }
}

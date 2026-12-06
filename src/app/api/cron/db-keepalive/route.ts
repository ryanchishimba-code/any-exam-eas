import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { warmNeonCompute } from "@/lib/neon-warmup";

export const maxDuration = 60;
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Keep Neon compute from autosuspending between user traffic.
 * Neon scale-to-zero sleeps after ~5 minutes idle; this cron runs every
 * 3 minutes (see vercel.json) so compute stays warm ahead of study traffic.
 *
 * HTTP only. Prisma is capped at two connections per isolate. A TCP ping
 * queued behind a bank scan until the function was killed (pool timeout,
 * then UserExamPreference and ActivityLog writes waiting on the same slots).
 */
export async function GET(req: Request) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const warm = await warmNeonCompute("cron.db-keepalive", {
    maxAttempts: 2,
    timeoutMs: 8_000,
    baseDelayMs: 400,
  });

  return NextResponse.json(
    {
      ok: warm.ok,
      neonHttpMs: warm.ms,
      warmed: warm.ok,
    },
    {
      status: warm.ok ? 200 : 503,
      headers: warm.ok ? undefined : { "Retry-After": "30" },
    }
  );
}

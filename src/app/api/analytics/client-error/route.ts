import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceRateLimit } from "@/lib/api-rate-limit";
import { sanitizeClientError } from "@/lib/analytics/client-error-sanitize";
import { trackEvent } from "@/lib/analytics/events";
import { EVENT_TYPES } from "@/lib/analytics/types";

export const runtime = "nodejs";

const bodySchema = z.object({
  name: z.string().max(80).optional(),
  message: z.string().max(500).optional(),
  digest: z.string().max(80).optional(),
  path: z.string().max(200).optional(),
});

export async function POST(req: Request) {
  const limited = await enforceRateLimit(req, "client-error", 8, 60_000);
  if (limited) return limited;

  try {
    const body = bodySchema.parse(await req.json());
    const clean = sanitizeClientError(body);

    trackEvent({
      eventType: EVENT_TYPES.CLIENT_ERROR,
      category: "system",
      metadata: {
        name: clean.name,
        message: clean.message,
        path: clean.path,
        ...(clean.digest ? { digest: clean.digest } : {}),
      },
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}

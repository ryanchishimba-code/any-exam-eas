import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { enforceRateLimit } from "@/lib/api-rate-limit";
import { conversionBeaconSchema } from "@/lib/analytics/conversion-schema";
import { CONVERSION_EVENTS } from "@/lib/analytics/conversion-types";
import { saveConversionEvent } from "@/lib/analytics/conversions";
import { recordConversionOnce } from "@/lib/analytics/record-once";
import { optionalSessionGuard } from "@/lib/session-guard";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const limited = await enforceRateLimit(req, "analytics-conversion", 60, 60_000);
  if (limited) return limited;

  // Read the session before the body. Consuming the body first can make auth()
  // miss the session cookie, which stored daily_answer with a null userId.
  const guard = await optionalSessionGuard(req);
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const input = conversionBeaconSchema.parse(body);

    if (
      guard.userId &&
      (input.eventName === CONVERSION_EVENTS.CHECKOUT_STARTED ||
        input.eventName === CONVERSION_EVENTS.CAP_HIT)
    ) {
      await recordConversionOnce({
        userId: guard.userId,
        eventName: input.eventName,
        properties: input.properties,
      });
      return NextResponse.json({ ok: true });
    }

    await saveConversionEvent({
      eventName: input.eventName,
      properties: input.properties,
      userId: guard.userId,
      sessionId: input.sessionId,
      source: "web",
      req,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ZodError) {
      return NextResponse.json({ error: "Invalid conversion payload." }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  }
}

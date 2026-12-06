import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/api-rate-limit";
import { readServerBoardIntent } from "@/lib/auth/board-intent-server";
import { registerUser } from "@/lib/user-auth";
import { signUpSchema } from "@/lib/validators/auth";
import { ZodError } from "zod";
import { trackEvent, logActivity } from "@/lib/analytics/events";
import { formatTrialSource } from "@/lib/billing/trial-alert-content";
import { saveTypedConversion } from "@/lib/analytics/conversions";
import { CONVERSION_EVENTS } from "@/lib/analytics/conversion-types";
import { EVENT_TYPES } from "@/lib/analytics/types";
import { ageAttestationDateIso } from "@/lib/age-attestation";
import { readSignupUtms } from "@/lib/auth/signup-utms";
import { signupFromDailyProperties } from "@/lib/marketing/daily-trial";
import {
  attributionFromRefererHeader,
  cleanAttributionValue,
  mergeFirstTouch,
  readFirstTouchFromCookieHeader,
  type FirstTouchAttribution,
} from "@/lib/marketing/first-touch";
import {
  ADS_SIGNUP_COOKIE,
  adsCookieOptions,
  encodeSignupCookie,
} from "@/lib/analytics/google-ads";

export const runtime = "nodejs";

export async function POST(req: Request) {
  /** Per-IP burst; real users spread across IPs. Raised for high-concurrency signup waves. */
  const limited = await enforceRateLimit(req, "register", 30, 60_000);
  if (limited) return limited;

  try {
    const body = await req.json();
    const parsed = signUpSchema.parse(body);
    const carriedBoard = parsed.examSlug ? null : await readServerBoardIntent(req);
    const input = carriedBoard ? { ...parsed, examSlug: carriedBoard } : parsed;
    const raw = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const text = (key: string) => (typeof raw[key] === "string" ? raw[key] : null);
    const utms = readSignupUtms(raw);
    const fromBody: FirstTouchAttribution = {
      ...utms,
      referrer: cleanAttributionValue(text("referrer"), 300),
    };
    const touch = mergeFirstTouch(
      mergeFirstTouch(readFirstTouchFromCookieHeader(req.headers.get("cookie")), fromBody),
      attributionFromRefererHeader(req.headers.get("referer"))
    );
    const user = await registerUser(input, {
      signupSource: formatTrialSource({
        utmSource: touch.utmSource,
        utmMedium: touch.utmMedium,
        utmCampaign: touch.utmCampaign,
        utmContent: text("utm_content") ?? text("utmContent"),
        referrer: touch.referrer ?? req.headers.get("referer"),
      }),
      attribution: touch,
    });

    void import("@/lib/legal/consent-record").then(({ recordUserLegalConsent }) =>
      recordUserLegalConsent({
        userId: user.id,
        signupMethod: "credentials",
        req,
        metadata: {
          plan: input.plan,
          examSlug: input.examSlug,
          tier: input.tier,
          interval: input.interval,
          dateOfBirthProvided: Boolean(input.dateOfBirth),
          ageAttestedAt: ageAttestationDateIso(),
        },
      })
    );

    trackEvent({
      userId: user.id,
      eventType: EVENT_TYPES.USER_REGISTERED,
      category: "auth",
      metadata: { plan: user.plan },
      req,
    });
    saveTypedConversion(
      CONVERSION_EVENTS.SIGNUP_COMPLETED,
      {
        plan: input.plan,
        tier: input.tier,
        interval: input.interval,
        exam_slug: input.examSlug,
      },
      { userId: user.id, req }
    );
    const fromDaily = signupFromDailyProperties({
      ...utms,
      board: input.examSlug,
    });
    if (fromDaily) {
      saveTypedConversion(CONVERSION_EVENTS.SIGNUP_FROM_DAILY, fromDaily, {
        userId: user.id,
        req,
      });
    }
    void logActivity({
      userId: user.id,
      action: "register",
      summary: `Account created (${user.plan} plan)`,
      metadata: { plan: user.plan },
    });

    const response = NextResponse.json({
      ok: true,
      user,
      plan: user.passRedeemed ? "pass" : user.plan,
      passRedeemed: Boolean(user.passRedeemed),
    });
    const signupCookie = encodeSignupCookie({
      method: "email",
      userId: user.id,
      trial: user.plan === "trial" && !user.passRedeemed,
    });
    if (signupCookie) {
      response.cookies.set(ADS_SIGNUP_COOKIE, signupCookie, adsCookieOptions());
    }
    return response;
  } catch (e) {
    if (e instanceof ZodError) {
      const message = e.errors[0]?.message ?? "Invalid registration data.";
      return NextResponse.json({ error: message }, { status: 400 });
    }
    const message = e instanceof Error ? e.message : "Registration failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

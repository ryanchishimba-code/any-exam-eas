import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  convertTrialSubscriptionToPaid,
  createCheckoutSession,
  createEmbeddedCheckoutSession,
  isUsableStripeSubscriptionId,
} from "@/lib/stripe";
import {
  compPassCanStartPaidCheckout,
  getSubscriptionAccess,
} from "@/lib/subscription-access";
import { isStripeConfigured } from "@/lib/payments";
import {
  formatPlanUsd,
  getBillingPlanTier,
  parseBillingInterval,
  renewalIntervalWord,
} from "@/lib/billing-plans";
import {
  PAID_RENEWAL_CONSENT_VERSION,
  paidRenewalConsentText,
  requestClientIp,
} from "@/lib/marketing/legal-copy";
import {
  isPaymentModeChoiceEnabled,
  parsePaymentMode,
} from "@/lib/billing-payment-mode";
import { requireSessionGuard } from "@/lib/session-guard";
import { requireOneTimeStripePriceId, requireStripePriceId } from "@/lib/stripe-prices";
import { parseSubscriptionTier } from "@/lib/subscription-tiers";
import { CONVERSION_EVENTS } from "@/lib/analytics/conversion-types";
import { recordConversionOnce } from "@/lib/analytics/record-once";
import { ROUTES } from "@/lib/routes";
import {
  ADS_PURCHASE_COOKIE,
  STRIPE_CHECKOUT_SUCCESS_PATH,
  adsCookieOptions,
  buildConfirmedPurchase,
  encodePurchaseCookie,
} from "@/lib/analytics/google-ads";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const guard = await requireSessionGuard(req);
  if (!guard.ok) return guard.response;

  const session = guard.session;
  if (!session.user.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isStripeConfigured()) {
    return NextResponse.json(
      {
        error:
          "Payments are not configured yet. Add Stripe keys in environment variables.",
      },
      { status: 503 }
    );
  }

  const origin = req.headers.get("origin") ?? process.env.NEXTAUTH_URL ?? "http://localhost:3000";
  const access = await getSubscriptionAccess(session.user.id);
  const sub = await prisma.subscription.findUnique({
    where: { userId: session.user.id },
  });

  const body = await req.json().catch(() => ({}));
  const embedded = body?.embedded === true;
  const reactivating = body?.reactivate === true;
  // Card-free trials never open a Stripe session. Signup and /checkout (without
  // plan=subscribe) start the app trial. Existing Stripe trials still convert below.
  if (body?.plan === "trial") {
    return NextResponse.json(
      {
        error:
          "Free trials do not use checkout. Start the card-free trial from signup.",
        code: "CARD_FREE_TRIAL_ONLY",
      },
      { status: 400 }
    );
  }
  const plan = "subscribe" as const;
  const tier = parseSubscriptionTier(body?.tier ?? sub?.planTier);
  const interval = parseBillingInterval(body?.interval ?? sub?.planInterval);
  // Pay-once is only honored when the choice is live and the user is buying, not trialing.
  const paymentMode =
    isPaymentModeChoiceEnabled() && plan === "subscribe"
      ? parsePaymentMode(body?.paymentMode)
      : ("auto" as const);
  const oneTime = paymentMode === "manual";

  if (
    access.hasAccess &&
    access.status === "active" &&
    !compPassCanStartPaidCheckout(access, sub?.stripeSubscriptionId)
  ) {
    // A pay-once window can be topped up early; it stacks onto the remaining time.
    // A complimentary pass is not a Stripe subscription, so paid Checkout stays open.
    const extendingOneTime = oneTime && sub?.purchaseType === "one_time";
    if (!extendingOneTime) {
      return NextResponse.json(
        {
          error:
            sub?.purchaseType === "one_time"
              ? "You already have access. Choose “Pay once” to add more time, or manage billing in Settings."
              : "You already have an active subscription. Change your plan in Settings.",
        },
        { status: 400 }
      );
    }
  }

  if (access.status === "past_due") {
    return NextResponse.json(
      {
        error:
          "Your last payment failed. Update your payment method in Settings to reactivate your account.",
      },
      { status: 400 }
    );
  }

  try {
    const { stripe: stripeClient } = await import("@/lib/stripe");
    const prices = await import("@/lib/stripe-prices");
    if (oneTime) {
      requireOneTimeStripePriceId(tier, interval);
      if (stripeClient) {
        await prices.assertOneTimeStripePriceMatchesConfig(stripeClient, tier, interval);
      }
    } else {
      requireStripePriceId(tier, interval);
      if (stripeClient) {
        await prices.assertStripePriceMatchesConfig(stripeClient, tier, interval);
      }
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Billing price not configured";
    console.error("[stripe/checkout] price config failed", {
      tier,
      interval,
      paymentMode,
      message,
    });
    return NextResponse.json({ error: message }, { status: 503 });
  }

  let stripeCouponId: string | null = null;
  let promoCode: string | null = null;
  let promoValidation = null;
  let upgradeOfferId: string | null = null;
  const offerToken = typeof body?.offerToken === "string" ? body.offerToken.trim() : "";
  const requestedPromo = typeof body?.promoCode === "string" ? body.promoCode.trim() : "";

  if (offerToken) {
    try {
      const { evaluateTrialUpgradeOffer } = await import("@/lib/billing/trial-upgrade-offer-db");
      const { resolveCheckoutOffer } = await import("@/lib/billing/trial-upgrade-offer");
      const evaluation = await evaluateTrialUpgradeOffer({
        userId: session.user.id,
        token: offerToken,
        subscription: sub,
      });
      const resolution = resolveCheckoutOffer({
        tokenPresent: true,
        status: evaluation.status,
        offerId: evaluation.offerId,
        promoCodePresent: Boolean(requestedPromo),
      });
      if (resolution.action === "reject") {
        return NextResponse.json({ error: resolution.message }, { status: 400 });
      }
      if (resolution.action === "apply") {
        const { resolveTrialUpgradeCouponId } = await import("@/lib/billing/trial-upgrade-coupon");
        const { stripe: stripeClient } = await import("@/lib/stripe");
        if (!stripeClient) {
          return NextResponse.json(
            { error: "The upgrade offer could not be applied. Try again in a moment." },
            { status: 503 }
          );
        }
        stripeCouponId = await resolveTrialUpgradeCouponId(stripeClient);
        upgradeOfferId = resolution.offerId;
      }
    } catch (error) {
      console.error(
        "[stripe/checkout] trial upgrade offer failed",
        error instanceof Error ? error.message : error
      );
      return NextResponse.json(
        { error: "The upgrade offer could not be applied. Try again in a moment." },
        { status: 503 }
      );
    }
  } else if (requestedPromo) {
    const { validateDiscount } = await import("@/lib/discount");
    const promo = await validateDiscount({
      code: requestedPromo,
      plan,
      interval,
      userId: session.user.id,
    });
    promoValidation = promo;
    if (promo.valid) {
      promoCode = promo.code;
      if (promo.stripeCouponId) {
        stripeCouponId = promo.stripeCouponId;
      }
    }
  }

  // First-month 20% is off the product line (FIRST_MONTH_DISCOUNT_ENABLED).
  // shouldApplyFirstMonthDiscount stays false so this path does not attach aee_first_month_20.
  // Not offered on pay-once: the coupon is scoped to a recurring first invoice.
  if (!stripeCouponId && !oneTime) {
    const {
      shouldApplyFirstMonthDiscount,
      resolveFirstMonthCouponId,
    } = await import("@/lib/billing/first-month-discount");
    if (shouldApplyFirstMonthDiscount({ interval, sub })) {
      try {
        const { stripe: stripeClient } = await import("@/lib/stripe");
        if (stripeClient) {
          stripeCouponId = await resolveFirstMonthCouponId(stripeClient);
        }
      } catch (e) {
        console.warn(
          "[stripe/checkout] first-month coupon unavailable",
          e instanceof Error ? e.message : e
        );
      }
    }
  }

  const recurringPaid = plan === "subscribe" && !oneTime;
  if (recurringPaid && body?.renewalConsent !== true) {
    return NextResponse.json(
      { error: "Confirm the renewal terms before paying." },
      { status: 400 }
    );
  }
  const renewalConsent = recurringPaid
    ? {
        version: PAID_RENEWAL_CONSENT_VERSION,
        acceptedAt: new Date().toISOString(),
        ip: requestClientIp(req),
        text: paidRenewalConsentText(
          formatPlanUsd(getBillingPlanTier(tier, interval).totalUsd),
          renewalIntervalWord(interval)
        ),
      }
    : null;

  // Mid-trial upgrade with Stripe sub + card on file: end trial now and start billing.
  // Pay-once skips this — converting the trial would leave a renewing subscription.
  if (
    plan === "subscribe" &&
    !oneTime &&
    access.status === "trialing" &&
    isUsableStripeSubscriptionId(sub?.stripeSubscriptionId)
  ) {
    try {
      const converted = await convertTrialSubscriptionToPaid({
        stripeSubscriptionId: sub!.stripeSubscriptionId!,
        userId: session.user.id,
        tier,
        interval,
        stripeCouponId,
        promoCode,
        upgradeOfferId,
        renewalConsent,
      });
      const response = NextResponse.json({
        upgraded: true,
        status: converted.status,
        redirectTo: `${ROUTES.dashboard}?checkout=success`,
        promo: promoValidation,
        tier,
        interval,
      });
      if (converted.charge) {
        const purchase = buildConfirmedPurchase({
          transactionId: converted.stripeSubscriptionId,
          amountCents: converted.charge.amountCents,
          currency: converted.charge.currency,
          tier,
          interval,
        });
        const purchaseCookie = purchase ? encodePurchaseCookie(purchase) : null;
        if (purchaseCookie) {
          response.cookies.set(ADS_PURCHASE_COOKIE, purchaseCookie, adsCookieOptions());
        }
      }
      return response;
    } catch (e) {
      if (e instanceof Error && (e.name === "NoPaymentMethodError" || e.message === "NO_PAYMENT_METHOD")) {
        // Fall through to Checkout Session to collect a payment method.
        console.info("[stripe/checkout] trial convert needs payment method — opening checkout");
      } else {
        const message = e instanceof Error ? e.message : "Could not upgrade trial";
        console.error("[stripe/checkout] trial convert failed", { message });
        return NextResponse.json({ error: message }, { status: 500 });
      }
    }
  }

  const baseParams = {
    customerEmail: session.user.email,
    userId: session.user.id,
    stripeCustomerId: sub?.stripeCustomerId,
    plan,
    tier,
    interval,
    paymentMode,
    stripeCouponId,
    promoCode,
    upgradeOfferId,
    renewalConsent,
    successUrl: `${origin}${STRIPE_CHECKOUT_SUCCESS_PATH}`,
    // Hosted Checkout cancel should return to plan review, not the marketing page.
    cancelUrl: `${origin}/checkout?cancelled=1&plan=${plan}&tier=${tier}&interval=${interval}${
      paymentMode === "manual" ? "&mode=manual" : ""
    }${reactivating ? "&reactivate=1" : ""}${
      upgradeOfferId ? `&offer=${encodeURIComponent(offerToken)}` : ""
    }`,
  };

  try {
    if (embedded) {
      const checkout = await createEmbeddedCheckoutSession(baseParams);
      if (!checkout.client_secret) {
        return NextResponse.json(
          { error: "Could not start embedded checkout." },
          { status: 500 }
        );
      }
      await recordConversionOnce({
        userId: guard.userId,
        eventName: CONVERSION_EVENTS.CHECKOUT_STARTED,
        properties: { plan, tier, interval },
      });
      return NextResponse.json({
        clientSecret: checkout.client_secret,
        promo: promoValidation,
        tier,
        interval,
        paymentMode,
      });
    }

    const checkout = await createCheckoutSession(baseParams);
    await recordConversionOnce({
      userId: guard.userId,
      eventName: CONVERSION_EVENTS.CHECKOUT_STARTED,
      properties: { plan, tier, interval },
    });
    return NextResponse.json({
      url: checkout.url,
      promo: promoValidation,
      tier,
      interval,
      paymentMode,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Checkout failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

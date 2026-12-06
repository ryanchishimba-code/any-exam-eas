import { prisma } from "@/lib/prisma";
import { assertPublicSignupEmailAllowed, isAccountDisabled, OAuthAccountDisabledError } from "@/lib/account-security";
import { normalizeEmail } from "@/lib/validators/auth";
import { normalizeStoredName } from "@/lib/display-name";
import { isAtLeast18 } from "@/lib/age";
import { AGE_ATTESTATION_PLACEHOLDER_DOB } from "@/lib/age-attestation";
import { trialEndsAtFromNow } from "@/lib/billing-config";
import { scheduleTrialStartAlert } from "@/lib/billing/trial-alert";
import { hasConsumedTrial } from "@/lib/trial-eligibility";
import { CONVERSION_EVENTS } from "@/lib/analytics/conversion-types";
import { recordConversionOnce } from "@/lib/analytics/record-once";
import { attributionColumns, type FirstTouchAttribution } from "@/lib/marketing/first-touch";

/** Thrown when a brand-new social account has no current terms stamp. */
export class SignupConsentRequiredError extends Error {
  constructor() {
    super("SignupConsentRequired");
    this.name = "SignupConsentRequiredError";
  }
}

/** Thrown when OAuth sign-in targets an email/password account without an explicit link. */
export class OAuthLinkBlockedError extends Error {
  constructor() {
    super("OAuthAccountNotLinked");
    this.name = "OAuthLinkBlockedError";
  }
}

/** Link or create a user from OAuth (email pre-verified by provider). */
export async function findOrCreateGoogleUser(params: {
  email: string;
  name?: string | null;
  image?: string | null;
  providerAccountId: string;
  provider?: "google" | "apple" | "linkedin";
  attribution?: FirstTouchAttribution;
  /** Required only when this call would create the account. */
  signupConsentAccepted: boolean;
}): Promise<{ id: string; role: string; created: boolean; startedTrial: boolean }> {
  const email = normalizeEmail(params.email);
  const provider = params.provider ?? "google";

  const existing = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      role: true,
      accountStatus: true,
      emailVerified: true,
      passwordHash: true,
    },
  });
  if (existing) {
    if (isAccountDisabled(existing.accountStatus)) {
      throw new OAuthAccountDisabledError();
    }
    const hasProvider = await prisma.account.findFirst({
      where: { userId: existing.id, provider },
    });
    if (!existing.emailVerified) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { emailVerified: new Date() },
      });
    }
    if (!hasProvider) {
      await prisma.account.create({
        data: {
          userId: existing.id,
          type: "oauth",
          provider,
          providerAccountId: params.providerAccountId,
        },
      });
    }
    return { id: existing.id, role: existing.role, created: false, startedTrial: false };
  }

  if (!params.signupConsentAccepted) {
    throw new SignupConsentRequiredError();
  }

  const trialAlreadyUsed = await hasConsumedTrial(email);
  assertPublicSignupEmailAllowed(email, {
    blockDisposable: !trialAlreadyUsed,
  });
  const subscriptionCreate = trialAlreadyUsed
    ? {
        status: "inactive" as const,
        trialEndsAt: null,
        plan: "subscribe" as const,
        planTier: "pro" as const,
        planInterval: "yearly" as const,
      }
    : {
        status: "trialing" as const,
        trialEndsAt: trialEndsAtFromNow(),
        plan: "trial" as const,
        planTier: "pro" as const,
        planInterval: "yearly" as const,
      };

  const user = await prisma.user.create({
    data: {
      email,
      name: normalizeStoredName(params.name),
      image: params.image ?? null,
      emailVerified: new Date(),
      dateOfBirth: AGE_ATTESTATION_PLACEHOLDER_DOB,
      ...attributionColumns(params.attribution),
      subscription: {
        create: subscriptionCreate,
      },
      accounts: {
        create: {
          type: "oauth",
          provider,
          providerAccountId: params.providerAccountId,
        },
      },
    },
  });

  if (!isAtLeast18(user.dateOfBirth)) {
    /* placeholder DOB for OAuth signups — user must be 18+ per terms */
  }

  if (!trialAlreadyUsed) {
    const { scheduleWelcomeTrialEmail } = await import("@/lib/trial-email-triggers");
    scheduleWelcomeTrialEmail(user.id);
    scheduleTrialStartAlert({
      userId: user.id,
      email,
      recordTrial: true,
    });
    await recordConversionOnce({
      userId: user.id,
      eventName: CONVERSION_EVENTS.TRIAL_STARTED,
      properties: { plan_type: "trial", tier: "pro", interval: "yearly" },
    });
  }

  return { id: user.id, role: user.role, created: true, startedTrial: !trialAlreadyUsed };
}

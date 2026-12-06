import { Prisma } from "@prisma/client";
import type { User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { executeWithRetry } from "@/lib/db-resilience";
import { isAtLeast18 } from "@/lib/age";
import { AGE_ATTESTATION_PLACEHOLDER_DOB } from "@/lib/age-attestation";
import {
  assertPublicSignupEmailAllowed,
  clearAccountDeviceSessions,
  credentialsLoginBlocked,
} from "@/lib/account-security";
import {
  hashPassword,
  passwordCredentialFields,
  verifyPassword,
} from "@/lib/password-hash";
import { signUpSchema, normalizeEmail, type SignUpInput } from "@/lib/validators/auth";
import { joinPersonName, normalizeStoredName } from "@/lib/display-name";
import { parseBillingInterval } from "@/lib/billing-plans";
import { parseSubscriptionTier } from "@/lib/subscription-tiers";
import { scheduleTrialStartAlert } from "@/lib/billing/trial-alert";
import { scheduleWelcomeTrialEmail } from "@/lib/trial-email-triggers";
import { hasConsumedTrial } from "@/lib/trial-eligibility";
import { trialEndsAtFromNow } from "@/lib/billing-config";
import { redeemFreePassOnTx } from "@/lib/promo/redeem-free-pass";
import { CONVERSION_EVENTS } from "@/lib/analytics/conversion-types";
import { recordConversionOnce } from "@/lib/analytics/record-once";
import { attributionColumns, type FirstTouchAttribution } from "@/lib/marketing/first-touch";

/** Outer wrap stays light — Prisma $extends already retries; stacking caused pool pile-up. */
const REGISTER_RETRIES = 2;

async function withRegisterRetry<T>(fn: () => Promise<T>): Promise<T> {
  return executeWithRetry(fn, {
    label: "auth.register",
    maxAttempts: REGISTER_RETRIES,
    baseDelayMs: 80,
    timeoutMs: 20_000,
  });
}

/** Null until the student adds a name after the first session. */
function storedSignupName(firstName?: string, lastName?: string): string | null {
  const joined = joinPersonName(firstName ?? "", lastName ?? "");
  if (!joined) return null;
  return normalizeStoredName(joined) ?? joined;
}

/** Public user fields — never expose passwordHash to clients. */
export type SafeUser = Pick<User, "id" | "email" | "name" | "createdAt" | "lastLoginAt">;

export function toSafeUser(user: User): SafeUser {
  return {
    id: user.id,
    email: user.email,
    name: normalizeStoredName(user.name) ?? user.name,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

/** Fields required for credential sign-in — keeps login queries lean. */
export type CredentialUser = Pick<
  User,
  "id" | "email" | "name" | "passwordHash" | "accountStatus" | "role"
>;

export async function findUserForCredentials(email: string): Promise<CredentialUser | null> {
  const normalized = normalizeEmail(email);
  const user = await prisma.user.findUnique({
    where: { email: normalized },
    select: {
      id: true,
      email: true,
      name: true,
      passwordHash: true,
      accountStatus: true,
      role: true,
    },
  });
  if (user) return user;

  // Legacy rows before lowercase normalization — one fallback query only when needed.
  return prisma.user.findFirst({
    where: { email: { equals: normalized, mode: "insensitive" } },
    select: {
      id: true,
      email: true,
      name: true,
      passwordHash: true,
      accountStatus: true,
      role: true,
    },
  });
}

export async function findUserByEmail(email: string): Promise<User | null> {
  const normalized = normalizeEmail(email);
  const exact = await prisma.user.findUnique({
    where: { email: normalized },
  });
  if (exact) return exact;

  return prisma.user.findFirst({
    where: { email: { equals: normalized, mode: "insensitive" } },
  });
}

export async function verifyUserPassword(
  email: string,
  password: string
): Promise<CredentialUser | null> {
  const result = await authenticateCredentials(email, password);
  return result.ok ? result.user : null;
}

export type CredentialAuthFailure = "invalid" | "no_password" | "invalid_hash" | "blocked";

export type CredentialAuthResult =
  | { ok: true; user: CredentialUser }
  | { ok: false; reason: CredentialAuthFailure };

export async function authenticateCredentials(
  email: string,
  password: string
): Promise<CredentialAuthResult> {
  const user = await findUserForCredentials(email);
  if (!user) return { ok: false, reason: "invalid" };

  const blocked = credentialsLoginBlocked(user);
  if (blocked === "no_password") return { ok: false, reason: "no_password" };
  if (blocked === "invalid_hash") return { ok: false, reason: "invalid_hash" };
  if (blocked) return { ok: false, reason: "blocked" };

  if (!(await verifyPassword(password, user.passwordHash))) {
    return { ok: false, reason: "invalid" };
  }

  return { ok: true, user };
}

/** Set or rotate credentials password; clears device session history. */
export async function setUserPassword(
  userId: string,
  plainPassword: string
): Promise<void> {
  const passwordHash = await hashPassword(plainPassword);
  await prisma.user.update({
    where: { id: userId },
    data: passwordCredentialFields(passwordHash),
  });
  await clearAccountDeviceSessions(userId);
}

export async function recordUserLogin(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { lastLoginAt: new Date() },
  });
}

/**
 * A pass code skips the 5-day app trial and its welcome email. Verification
 * still sends. The trial is not consumed and is not started later on top of
 * the pass.
 */
export function resolveSignupEntitlement(plan: string, passCode: string | null | undefined) {
  const code = passCode?.trim() ?? "";
  const startsAppTrial = plan === "trial" && !code;
  return {
    passCode: code,
    startsAppTrial,
    sendsWelcomeTrialEmail: startsAppTrial,
    sendsVerificationEmail: true as const,
  };
}

export async function registerUser(
  input: SignUpInput,
  options?: { signupSource?: string | null; attribution?: FirstTouchAttribution }
): Promise<
  SafeUser & { plan: "trial" | "subscribe"; promoCode?: string; passRedeemed?: boolean }
> {
  const parsed = signUpSchema.parse(input);
  assertPublicSignupEmailAllowed(parsed.email, {
    blockDisposable: parsed.plan === "trial",
  });

  const dob = parsed.dateOfBirth
    ? new Date(parsed.dateOfBirth)
    : AGE_ATTESTATION_PLACEHOLDER_DOB;
  if (parsed.dateOfBirth && !isAtLeast18(dob)) {
    throw new Error("You must be at least 18 years old to create an account.");
  }

  const passwordHash = await hashPassword(parsed.password);
  const planTier = parseSubscriptionTier(parsed.tier);
  const planInterval = parseBillingInterval(parsed.interval);

  const entitlement = resolveSignupEntitlement(parsed.plan, parsed.passCode ?? "");
  const passCode = entitlement.passCode;

  if (parsed.plan === "trial" && !passCode && (await hasConsumedTrial(parsed.email))) {
    throw new Error(
      "This email has already used a free trial. Subscribe at the monthly rate instead."
    );
  }

  const startsAppTrial = entitlement.startsAppTrial;

  const subscriptionData = passCode
    ? {
        status: "inactive" as const,
        trialEndsAt: null,
        plan: "comp" as const,
        planTier: "pro" as const,
        planInterval,
      }
    : startsAppTrial
      ? {
          status: "trialing" as const,
          trialEndsAt: trialEndsAtFromNow(),
          plan: "trial" as const,
          planTier,
          planInterval,
        }
      : {
          status: "inactive" as const,
          trialEndsAt: null,
          plan: parsed.plan,
          planTier,
          planInterval,
        };

  try {
    const user = await withRegisterRetry(() =>
      prisma.$transaction(
        async (tx) => {
          const existing = await tx.user.findUnique({
            where: { email: parsed.email },
          });
          if (existing) {
            throw new Error("An account with this email already exists.");
          }

          const created = await tx.user.create({
            data: {
              email: parsed.email,
              name: storedSignupName(parsed.firstName, parsed.lastName),
              ...passwordCredentialFields(passwordHash),
              dateOfBirth: dob,
              ...attributionColumns(options?.attribution),
              subscription: { create: subscriptionData },
            },
          });
          if (passCode) {
            await redeemFreePassOnTx(tx, created.id, passCode);
          }
          return created;
        },
        { maxWait: 15_000, timeout: 45_000 }
      )
    );

    if (parsed.examSlug) {
      try {
        const { assignBoardIfUnset } = await import("@/lib/edtech/exam-preference");
        await assignBoardIfUnset(user.id, parsed.examSlug);
        if (parsed.testDate) {
          const { setUserExamTestDate } = await import("@/lib/edtech/user-metadata");
          await setUserExamTestDate(user.id, parsed.examSlug, parsed.testDate);
        }
      } catch (err) {
        console.error("[registerUser] failed to set exam preference:", err);
      }
    }

    if (startsAppTrial) {
      scheduleWelcomeTrialEmail(user.id);
      scheduleTrialStartAlert({
        userId: user.id,
        email: parsed.email,
        source: options?.signupSource ?? null,
        recordTrial: true,
      });
      await recordConversionOnce({
        userId: user.id,
        eventName: CONVERSION_EVENTS.TRIAL_STARTED,
        properties: { plan_type: "trial", tier: planTier, interval: planInterval },
      });
    }

    // Do not redeem promo codes at signup — that blocked checkout reuse after
    // abandoned or mid-trial upgrades. Redemption happens on successful Stripe pay.

    return {
      ...toSafeUser(user),
      plan: parsed.plan,
      promoCode: parsed.promoCode?.trim() || undefined,
      passRedeemed: Boolean(passCode),
    };
  } catch (e) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2002"
    ) {
      throw new Error("An account with this email already exists.");
    }
    throw e;
  }
}

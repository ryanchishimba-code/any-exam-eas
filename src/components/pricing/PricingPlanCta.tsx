"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useUserAccess } from "@/lib/client/use-user-access";
import { pricingCtaForVisitor } from "@/lib/marketing/pricing-visitor-cta";

/** Pricing button. Logged-out copy is the first paint. Trial and paid swap after access loads. */
export function PricingPlanCta({
  href,
  label,
  className,
}: {
  href: string;
  label: string;
  className?: string;
}) {
  const { status } = useSession();
  const access = useUserAccess();
  const cta = pricingCtaForVisitor({
    authenticated: status === "authenticated",
    loading: status === "loading" || (status === "authenticated" && access.loading),
    role: access.role,
    hasPremiumAccess: access.hasPremiumAccess,
    guestHref: href,
    guestLabel: label,
  });

  return (
    <Link className={className} href={cta.href} prefetch={false}>
      {cta.label}
    </Link>
  );
}

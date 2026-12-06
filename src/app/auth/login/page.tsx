import type { Metadata } from "next";
import { LoginPageView } from "@/components/auth/LoginPageView";
import { SITE_NAME } from "@/lib/site";

const LOGIN_TITLE = `Log In — ${SITE_NAME}`;
const LOGIN_DESCRIPTION =
  "Log in to AnyExamEasy to continue NCLEX, USMLE, NAPLEX, PANCE, FNP or NPTE practice. Your progress syncs securely across all of your devices.";

export const metadata: Metadata = {
  title: { absolute: LOGIN_TITLE },
  description: LOGIN_DESCRIPTION,
  alternates: { canonical: "/login" },
  robots: { index: false, follow: true },
  openGraph: {
    title: LOGIN_TITLE,
    description: LOGIN_DESCRIPTION,
  },
  twitter: {
    card: "summary",
    title: LOGIN_TITLE,
    description: LOGIN_DESCRIPTION,
  },
};

function one(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** Canonical login UI (also served via `/login` → rewrite/redirect). */
export default async function AuthLoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    reset?: string | string[];
    verify?: string | string[];
    error?: string | string[];
    code?: string | string[];
    callbackUrl?: string | string[];
  }>;
}) {
  const params = await searchParams;
  return (
    <LoginPageView
      resetSuccess={one(params.reset) === "success"}
      verify={one(params.verify)}
      authError={one(params.error)}
      authCode={one(params.code)}
      callbackUrl={one(params.callbackUrl)}
    />
  );
}

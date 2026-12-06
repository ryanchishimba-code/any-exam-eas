"use client";

import { useState } from "react";
import { AuthFocusLayout } from "@/components/auth/AuthFocusLayout";
import { LoginForm } from "@/components/LoginForm";

export function LoginPageView({
  resetSuccess = false,
  verify = null,
  authError = null,
  authCode = null,
  callbackUrl = null,
}: {
  resetSuccess?: boolean;
  verify?: string | null;
  authError?: string | null;
  authCode?: string | null;
  callbackUrl?: string | null;
}) {
  const [view, setView] = useState<"login" | "forgot">("login");
  const forgot = view === "forgot";

  return (
    <AuthFocusLayout
      title={forgot ? "Reset your password." : "Log in."}
      detail={
        forgot ? "Enter the email on your account. We'll send a link to choose a new one." : undefined
      }
    >
      <LoginForm
        onViewChange={setView}
        resetSuccess={resetSuccess}
        verify={verify}
        authError={authError}
        authCode={authCode}
        callbackUrl={callbackUrl}
      />
    </AuthFocusLayout>
  );
}

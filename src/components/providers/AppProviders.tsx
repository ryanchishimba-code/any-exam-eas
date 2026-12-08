"use client";

import type { Session } from "next-auth";
import { Suspense, type ReactNode } from "react";
import { BoardIntentBeacon } from "@/components/auth/BoardIntentBeacon";
import { SignupExamBridge } from "@/components/auth/SignupExamBridge";
import { SessionProvider } from "@/components/SessionProvider";
import { initialClientSession } from "@/lib/auth/client-session";
import { LoginModalRoot } from "@/components/auth/LoginModalRoot";
import { PageViewTrackerBoundary } from "@/components/analytics/PageViewTrackerBoundary";
import { AdsConversionFlush } from "@/components/analytics/AdsConversionFlush";
import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";
import { ShareFabLazy } from "@/components/share/ShareFabLazy";
import { ClientRecovery } from "@/components/ClientRecovery";
import { PwaRegister } from "@/components/PwaRegister";
import { AppQueryProvider } from "@/components/providers/AppQueryProvider";
import { PracticeSessionProvider } from "@/lib/client/practice-session-context";
import { UserAccessProvider } from "@/lib/client/user-access-context";
import { ThemeProvider } from "@/components/theme/ThemeProvider";

/** Single client boundary for root providers — avoids fragile multi-client imports in layout. */
export function AppProviders({
  children,
  session = null,
}: {
  children: ReactNode;
  session?: Session | null;
}) {
  return (
    <ThemeProvider>
      <AppQueryProvider>
        <GoogleAnalytics />
        <Suspense fallback={null}>
          <BoardIntentBeacon />
          <SignupExamBridge />
        </Suspense>
        <SessionProvider session={initialClientSession(session)}>
          <AdsConversionFlush />
          <UserAccessProvider>
            <LoginModalRoot>
              <ClientRecovery />
              <PwaRegister />
              <PageViewTrackerBoundary />
              <PracticeSessionProvider>
                {children}
                <ShareFabLazy />
              </PracticeSessionProvider>
            </LoginModalRoot>
          </UserAccessProvider>
        </SessionProvider>
      </AppQueryProvider>
    </ThemeProvider>
  );
}

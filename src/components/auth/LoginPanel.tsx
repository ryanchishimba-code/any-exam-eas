"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, Loader2 } from "lucide-react";
import {
  fetchAuthHealthWarning,
  messageFromCredentialsSignInThrow,
  messageFromUnknownAuthError,
  resolveSignInFailure
} from "@/lib/auth-client";
import { stampBoardIntentFromLocation } from "@/lib/auth/board-intent";
import { sanitizeCallbackUrl } from "@/lib/client/auth-routes";
import { completeLoginFlow } from "@/lib/client/post-login";
import { syncCrosswordProgress } from "@/lib/crossword/sync-progress";
import { ROUTES } from "@/lib/routes";
import {
  firstName,
  loadReturningUserHint,
  maskEmail,
  rememberEmail,
  saveReturningUserHint,
  type LoginMethod,
  type ReturningUserHint
} from "@/lib/client/returning-user";
import { AppleSignInButton } from "@/components/auth/AppleSignInButton";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { isAppleAuthButtonEnabled, isGoogleAuthButtonEnabled } from "@/lib/auth/oauth-buttons";
import { SocialLoginButton } from "@/components/social/SocialLoginButton";
import { InlineError, StatusMessage } from "@/components/ui/StatusMessage";

type LoginPanelProps = {
  callbackUrl?: string;
  onSuccess?: () => void;
  /** When set, forgot-password stays in the current surface (e.g. modal). */
  onForgotPassword?: () => void;
  forgotLinkClassName?: string;
};

function displayMethod(method?: LoginMethod): string | null {
  if (!method) return null;
  if (method === "magic" || method === "email") return "email & password";
  if (method === "apple") return "Apple";
  return method;
}

export function LoginPanel({
  callbackUrl = ROUTES.dashboard,
  onSuccess,
  onForgotPassword,
  forgotLinkClassName = "text-[var(--color-accent)] hover:underline"
}: LoginPanelProps) {
  const router = useRouter();
  const emailId = useId();
  const passwordId = useId();
  const safeCallbackUrl = sanitizeCallbackUrl(callbackUrl);
  const [hint, setHint] = useState<ReturningUserHint | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [configWarning, setConfigWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [redirectMessage, setRedirectMessage] = useState<string | null>(null);

  useEffect(() => {
    const stored = loadReturningUserHint();
    setHint(stored);
    setEmail(stored?.email ?? "");
    // Defer health check so it doesn't compete with first paint / autofill.
    const t = window.setTimeout(() => {
      void fetchAuthHealthWarning().then(setConfigWarning);
    }, 400);
    return () => window.clearTimeout(t);
  }, []);

  const displayName = hint?.name
    ? firstName(hint.name)
    : hint?.email
      ? firstName(null, hint.email)
      : null;

  const lastMethodLabel = displayMethod(hint?.lastMethod);

  function rememberMethod(method: LoginMethod) {
    const trimmed = email.trim() || hint?.email;
    if (!trimmed) return;
    saveReturningUserHint({ email: trimmed, name: hint?.name, lastMethod: method });
  }

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Enter a valid email address.");
      setLoading(false);
      return;
    }

    let acceptedCredentials = false;
    try {
      stampBoardIntentFromLocation();
      const res = await signIn("credentials", {
        email: trimmedEmail,
        password: password.trim(),
        redirect: false
});

      if (!res) {
        setError("Sign-in service did not respond. Try again in a moment.");
        setLoading(false);
        return;
      }
      if (res.error) {
        setError(resolveSignInFailure(res));
        setLoading(false);
        return;
      }

      acceptedCredentials = true;
      // Flip to redirecting immediately so the button stops waiting on routing APIs.
      setRedirecting(true);
      setRedirectMessage("Welcome back! Opening your Study Hub…");
      await syncCrosswordProgress();
      onSuccess?.();
      const result = await completeLoginFlow({
        router,
        callbackUrl: safeCallbackUrl,
        email: trimmedEmail,
        method: "email"
});
      setRedirectMessage(
        result.isPremium
          ? "Welcome back! Opening your Study Hub…"
          : "Welcome back! Almost there…"
      );
    } catch (err) {
      setRedirecting(false);
      setRedirectMessage(null);
      setError(
        acceptedCredentials
          ? messageFromUnknownAuthError(err)
          : messageFromCredentialsSignInThrow(err)
      );
      setLoading(false);
    }
  }

  const googleEnabled = isGoogleAuthButtonEnabled();
  const appleEnabled = isAppleAuthButtonEnabled();
  const linkedinEnabled = process.env.NEXT_PUBLIC_LINKEDIN_AUTH_ENABLED === "true";
  const googleHighlighted = hint?.lastMethod === "google";
  const appleHighlighted = hint?.lastMethod === "apple";

  const busy = loading || redirecting;
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const showEmailError = emailTouched && email.trim().length > 0 && !emailValid;

  return (
    <div className="space-y-5">
      {redirectMessage && <StatusMessage variant="success">{redirectMessage}</StatusMessage>}

      {lastMethodLabel && !redirecting && (
        <p className="text-center text-xs text-[var(--color-ink-muted)]">
          Last signed in with{" "}
          <span className="font-medium capitalize text-[var(--color-ink)]">{lastMethodLabel}</span>
        </p>
      )}

      {configWarning && <StatusMessage variant="warning">{configWarning}</StatusMessage>}

      {googleEnabled && (
        <GoogleSignInButton
          callbackUrl={safeCallbackUrl}
          highlighted={googleHighlighted}
          large
          onClick={() => rememberMethod("google")}
        />
      )}

      {appleEnabled && (
        <AppleSignInButton
          callbackUrl={safeCallbackUrl}
          highlighted={appleHighlighted}
          large
          onClick={() => rememberMethod("apple")}
        />
      )}

      <SocialLoginButton
        provider="linkedin"
        callbackUrl={safeCallbackUrl}
        large
        onClick={() => rememberMethod("linkedin")}
      />

      {(googleEnabled || appleEnabled || linkedinEnabled) && (
        <div className="relative py-1">
          <div className="absolute inset-0 flex items-center">
            <div className="login-panel-or-rule w-full border-t border-black/[0.06]" />
          </div>
          <p className="login-panel-or relative mx-auto w-fit bg-white px-3 text-sm font-semibold text-[var(--color-ink)]">
            or log in with email
          </p>
        </div>
      )}

      <form onSubmit={handlePasswordLogin} className="space-y-3" noValidate aria-busy={busy}>
        <div>
          <label htmlFor={emailId} className="mb-1.5 block text-sm font-semibold text-[var(--color-ink)]">
            Email
          </label>
          <input
            id={emailId}
            name="email"
            required
            type="email"
            autoComplete="email"
            placeholder="name@email.com"
            value={email}
            disabled={busy}
            aria-invalid={showEmailError || undefined}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError("");
            }}
            onBlur={(e) => {
              setEmailTouched(true);
              rememberEmail(e.target.value, { name: hint?.name, lastMethod: hint?.lastMethod });
            }}
            className="apple-input"
          />
          {showEmailError && (
            <p className="mt-1.5 text-xs text-[var(--color-danger,#dc2626)]" role="alert">
              Enter a valid email address.
            </p>
          )}
        </div>
        <div>
          <label htmlFor={passwordId} className="mb-1.5 block text-sm font-semibold text-[var(--color-ink)]">
            Password
          </label>
          <div className="relative">
            <input
              id={passwordId}
              name="password"
              required
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Password"
              value={password}
              disabled={busy}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError("");
              }}
              className="apple-input pr-14"
            />
            <button
              type="button"
              data-overlay="password-toggle"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-[#334155]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
            </button>
          </div>
        </div>
        <div className="flex justify-end">
          {onForgotPassword ? (
            <button
              type="button"
              onClick={onForgotPassword}
              className={`-my-1 inline-flex min-h-[44px] items-center py-2 text-sm font-medium ${forgotLinkClassName}`}
            >
              Forgot Password?
            </button>
          ) : (
            <Link
              href="/forgot-password"
              className={`-my-1 inline-flex min-h-[44px] items-center py-2 text-sm font-medium ${forgotLinkClassName}`}
            >
              Forgot Password?
            </Link>
          )}
        </div>
        {error && <InlineError>{error}</InlineError>}
        <button
          type="submit"
          disabled={busy || !!configWarning}
          className="login-modal-btn-primary w-full"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Lock className="h-4 w-4" aria-hidden />
          )}
          {redirecting
            ? "Welcome back…"
            : loading
              ? "Signing in…"
              : displayName
                ? `Continue as ${displayName}`
                : "Log in"}
        </button>
      </form>

      {hint?.email && (
        <p className="text-center text-xs text-[var(--color-ink-muted)]">
          Continuing as {maskEmail(hint.email)}
        </p>
      )}
    </div>
  );
}

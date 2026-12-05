import { ACCOUNT_IP_LIMIT_MESSAGE, IP_REQUIRED_MESSAGE } from "@/lib/account-ip-messages";

const WRONG_EMAIL_OR_PASSWORD = "Wrong email or password.";
const UNEXPECTED_AUTH_MESSAGE = "Something went wrong. Please try again.";

/**
 * WebKit's JSON and URL parsers throw "The string did not match the expected pattern."
 * Chrome throws "Unexpected token '<'" or "Invalid URL". next-auth's
 * `signIn({ redirect: false })` does `res.json()` then `new URL(data.url)`.
 * A bad password is `error=CredentialsSignin&code=credentials`; when that
 * callback is an HTML redirect (or a relative url), the client throws here
 * instead of returning the credentials result.
 */
function isCredentialsCallbackParseError(text: string): boolean {
  return (
    /did not match the expected pattern/i.test(text) ||
    /unexpected token\s*</i.test(text) ||
    /(?:^|\s)invalid url/i.test(text) ||
    /failed to construct ['"]url['"]/i.test(text)
  );
}

function isInternalAuthDetail(text: string): boolean {
  return /NEXTAUTH_SECRET|DATABASE_URL|AUTH_SECRET|unexpected response|prisma|ECONNREFUSED|postgres|stack trace|at \//i.test(
    text
  );
}

function logAuthError(err: unknown): void {
  console.error("Auth error", err);
}

/** Map NextAuth client errors to user-friendly copy (avoids cryptic browser/parse messages). */
export function messageForSignInError(
  error?: string | null,
  code?: string | null
): string {
  const reason = code && code !== "credentials" ? code : error;

  if (!reason) return "Invalid email or password.";
  if (reason === "too_many_ips") return ACCOUNT_IP_LIMIT_MESSAGE;
  if (reason === "ip_required") return IP_REQUIRED_MESSAGE;
  if (reason === "oauth_only") {
    return "This email uses Google or Apple sign-in. Use those buttons above, or reset your password if you previously set one.";
  }
  if (reason === "password_reset_required") {
    return "Your password needs to be reset before you can log in. Use Forgot Password below.";
  }
  if (reason === "account_disabled") {
    return "This account is suspended or closed. Contact support if you need help.";
  }
  if (reason === "database_unavailable") {
    return "Sign-in is temporarily unavailable. Please wait a moment and try again.";
  }
  if (reason === "Configuration") {
    return "Sign-in is unavailable because the server is missing auth or database configuration.";
  }
  if (reason === "CredentialsSignin" || reason === "credentials") {
    return WRONG_EMAIL_OR_PASSWORD;
  }
  if (reason === "OAuthAccountNotLinked") {
    return "This email is registered with a password. Log in with email and password, or use Google/Apple above.";
  }
  return "Could not log in. Please try again.";
}

/** Prefer Auth.js `code` over generic `error` from signIn({ redirect: false }). */
export function resolveSignInFailure(result?: {
  error?: string | null;
  code?: string | null;
} | null): string {
  return messageForSignInError(result?.error, result?.code);
}

export async function fetchAuthHealthWarning(): Promise<string | null> {
  try {
    const res = await fetch("/api/health?config=1", { cache: "no-store" });
    const data = (await res.json()) as { ok?: boolean };

    if (!data.ok) {
      return "This deployment is not fully configured yet. Redeploy after setting required environment variables in Vercel.";
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Thrown `signIn("credentials")` failure, before a session exists.
 * A callback parse error is the CredentialsSignin result the client dropped.
 */
export function messageFromCredentialsSignInThrow(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  if (isCredentialsCallbackParseError(text)) {
    logAuthError(err);
    return WRONG_EMAIL_OR_PASSWORD;
  }
  return messageFromUnknownAuthError(err);
}

/** Unexpected auth failures. Never surfaces env var names or parser internals. */
export function messageFromUnknownAuthError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  if (/fetch|network|failed to load/i.test(text)) {
    return "Could not reach the sign-in service. Check your connection and try again.";
  }
  if (isCredentialsCallbackParseError(text) || isInternalAuthDetail(text)) {
    logAuthError(err);
    return UNEXPECTED_AUTH_MESSAGE;
  }
  return text || "Could not log in.";
}

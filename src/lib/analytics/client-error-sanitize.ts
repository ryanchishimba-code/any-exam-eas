const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const URL = /https?:\/\/\S+/gi;
const LONG_TOKEN = /\b[A-Za-z0-9_-]{24,}\b/g;

export type SanitizedClientError = {
  name: string;
  message: string;
  path: string;
  digest?: string;
};

function cleanPath(path: string | undefined): string {
  if (!path) return "";
  const noQuery = path.split("?")[0]?.split("#")[0] ?? "";
  if (!noQuery.startsWith("/") || noQuery.startsWith("//")) return "";
  return noQuery.slice(0, 120);
}

/** Keep a short diagnostic. Drop emails, URLs, query strings, and long tokens. */
export function sanitizeClientError(input: {
  name?: string;
  message?: string;
  digest?: string;
  path?: string;
}): SanitizedClientError {
  const name = (input.name ?? "Error").replace(/[^\w .:-]/g, "").trim().slice(0, 40) || "Error";
  let message = (input.message ?? "").replace(EMAIL, "[email]").replace(URL, "[url]");
  message = message.split("?")[0]?.split("#")[0] ?? "";
  message = message.replace(LONG_TOKEN, "[redacted]").replace(/\s+/g, " ").trim().slice(0, 180);
  const digest =
    input.digest && /^[a-zA-Z0-9_-]{6,64}$/.test(input.digest) ? input.digest : undefined;
  return {
    name,
    message,
    path: cleanPath(input.path),
    ...(digest ? { digest } : {}),
  };
}

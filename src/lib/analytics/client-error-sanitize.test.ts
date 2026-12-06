import { describe, expect, it } from "vitest";
import { sanitizeClientError } from "./client-error-sanitize";

describe("sanitizeClientError", () => {
  it("drops email, query strings, and long tokens", () => {
    const clean = sanitizeClientError({
      name: "TypeError",
      message: "Failed for ada@example.com on /dashboard?token=secret",
      digest: "abc123digest",
      path: "/dashboard?email=ada@example.com",
    });
    expect(clean.message).not.toContain("@");
    expect(clean.message).not.toContain("token");
    expect(clean.message).not.toContain("?");
    expect(clean.path).toBe("/dashboard");
    expect(clean.digest).toBe("abc123digest");
    expect(JSON.stringify(clean)).not.toContain("ada@example.com");
  });

  it("rejects a digest or path that is not a short identifier", () => {
    const clean = sanitizeClientError({
      message: "x".repeat(400),
      digest: "has spaces",
      path: "https://evil.example/phish",
    });
    expect(clean.message.length).toBeLessThanOrEqual(180);
    expect(clean.digest).toBeUndefined();
    expect(clean.path).toBe("");
    expect(clean.name).toBe("Error");
  });
});

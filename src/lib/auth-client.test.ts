import { afterEach, describe, expect, it, vi } from "vitest";
import {
  messageForSignInError,
  messageFromCredentialsSignInThrow,
  messageFromUnknownAuthError,
  resolveSignInFailure,
} from "@/lib/auth-client";

describe("auth error copy", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("maps a credentials sign-in result to the short password message", () => {
    expect(messageForSignInError("CredentialsSignin", "credentials")).toBe(
      "Wrong email or password."
    );
    expect(
      resolveSignInFailure({ error: "CredentialsSignin", code: "credentials" })
    ).toBe("Wrong email or password.");
    expect(messageForSignInError("oauth_only")).toBe(
      "This email uses Google or Apple sign-in. Use those buttons above, or reset your password if you previously set one."
    );
  });

  it("maps a dropped credentials callback to the password message and hides server details", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(
      messageFromCredentialsSignInThrow(
        new SyntaxError("The string did not match the expected pattern.")
      )
    ).toBe("Wrong email or password.");

    expect(
      messageFromUnknownAuthError(
        new SyntaxError("The string did not match the expected pattern.")
      )
    ).toBe("Something went wrong. Please try again.");
    expect(
      messageFromUnknownAuthError(
        new Error(
          "Registration returned an unexpected response (server may be missing DATABASE_URL on Vercel)."
        )
      )
    ).toBe("Something went wrong. Please try again.");

    expect(messageFromUnknownAuthError(new TypeError("Failed to fetch"))).toBe(
      "Could not reach the sign-in service. Check your connection and try again."
    );
    expect(
      messageFromUnknownAuthError(new Error("An account with this email already exists."))
    ).toBe("An account with this email already exists.");

    expect(errorSpy).toHaveBeenCalled();
    const logged = errorSpy.mock.calls.flat().join(" ");
    expect(logged).not.toContain("Wrong email or password.");
  });
});

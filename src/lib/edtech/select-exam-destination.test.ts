import { describe, expect, it } from "vitest";
import { selectExamDestination } from "./select-exam-destination";

describe("selectExamDestination", () => {
  it("shows the chooser for a bare visit and for switch mode", () => {
    expect(
      selectExamDestination({
        signedIn: true,
        hasPreference: true,
        switchMode: false,
        hasAppAccess: true,
      })
    ).toBe("chooser");
    expect(
      selectExamDestination({
        signedIn: true,
        hasPreference: true,
        switchMode: true,
        hasAppAccess: true,
      })
    ).toBe("chooser");
  });

  it("keeps the reactivate redirect and the logged-out login redirect", () => {
    expect(
      selectExamDestination({
        signedIn: true,
        hasPreference: true,
        switchMode: false,
        hasAppAccess: false,
      })
    ).toBe("reactivate");
    expect(
      selectExamDestination({
        signedIn: false,
        hasPreference: false,
        switchMode: false,
        hasAppAccess: false,
      })
    ).toBe("login");
  });
});

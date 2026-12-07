import { describe, expect, it } from "vitest";
import { footerSignupHref } from "@/lib/marketing/board-paths";

describe("footerSignupHref", () => {
  it("keeps the board on signup from a board landing", () => {
    expect(footerSignupHref("/nclex")).toBe("/signup?exam=nclex&board=nclex");
    expect(footerSignupHref("/naplex/")).toBe("/signup?exam=naplex&board=naplex");
    expect(footerSignupHref("/aanp-fnp")).toBe("/signup?exam=aanp-fnp&board=aanp-fnp");
  });

  it("stays generic off board landings", () => {
    expect(footerSignupHref("/")).toBe("/signup");
    expect(footerSignupHref("/pricing")).toBe("/signup");
    expect(footerSignupHref("/nclex/study-guide")).toBe("/signup");
  });
});

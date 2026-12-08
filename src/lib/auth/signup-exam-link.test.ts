import { describe, expect, it } from "vitest";
import { BOARD_INTENT_COOKIE } from "@/lib/auth/board-intent";
import { LANDING_TRIAL_HREF } from "@/lib/landing/trial-href";
import {
  examFromSignupSearch,
  resolveSignupExamForCta,
  signupHrefWithKnownExam,
} from "@/lib/auth/signup-exam-link";

describe("signup exam on a CTA", () => {
  it("prefers the page, then the query, then the last board", () => {
    expect(
      resolveSignupExamForCta({
        pathname: "/naplex",
        search: "?exam=usmle",
        cookieHeader: `${BOARD_INTENT_COOKIE}=pance`,
      })
    ).toBe("naplex");
    expect(
      resolveSignupExamForCta({
        pathname: "/",
        search: "?utm_campaign=nclex_spring",
        cookieHeader: `${BOARD_INTENT_COOKIE}=pance`,
      })
    ).toBe("nclex");
    expect(
      resolveSignupExamForCta({
        pathname: "/pricing",
        search: "",
        cookieHeader: `${BOARD_INTENT_COOKIE}=aanp-fnp`,
      })
    ).toBe("aanp-fnp");
    expect(resolveSignupExamForCta({ pathname: "/daily/npte-pt" })).toBe("npte-pt");
    expect(resolveSignupExamForCta({ pathname: "/", pageExam: "usmle" })).toBe("usmle");
    expect(resolveSignupExamForCta({ pathname: "/about" })).toBeNull();
  });

  it("reads a board out of exam, field, and utm params", () => {
    expect(examFromSignupSearch("?exam=naplex")).toBe("naplex");
    expect(examFromSignupSearch("?field=nursing")).toBe("nclex");
    expect(examFromSignupSearch("?utm_content=board-pance")).toBe("pance");
    expect(examFromSignupSearch("?utm=not-a-board")).toBeNull();
  });

  it("adds the exam to a bare signup link and leaves a named one alone", () => {
    expect(signupHrefWithKnownExam(LANDING_TRIAL_HREF, "usmle")).toBe(
      `${LANDING_TRIAL_HREF}&board=usmle&exam=usmle`
    );
    expect(signupHrefWithKnownExam("/signup", "nclex")).toBe("/signup?board=nclex&exam=nclex");
    expect(signupHrefWithKnownExam(`${LANDING_TRIAL_HREF}&exam=pance`, "nclex")).toBe(
      `${LANDING_TRIAL_HREF}&exam=pance`
    );
    expect(signupHrefWithKnownExam("/pricing", "nclex")).toBe("/pricing");
    expect(signupHrefWithKnownExam(LANDING_TRIAL_HREF, null)).toBe(LANDING_TRIAL_HREF);
  });
});

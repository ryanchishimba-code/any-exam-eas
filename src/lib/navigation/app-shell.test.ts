import { describe, expect, it } from "vitest";
import {
  headerBoardExamSlug,
  hideMarketingChrome,
  isAppShellRoute,
  isExamPracticeLockedRoute,
  isFullExamSessionRoute,
  isImmersiveAppRoute,
  isMinimalChromeRoute,
  isStudyGuideReaderRoute,
} from "./app-shell";

describe("app-shell routes", () => {
  it("locks exam switching on question bank and full-exam launcher", () => {
    expect(isExamPracticeLockedRoute("/question-bank")).toBe(true);
    expect(isExamPracticeLockedRoute("/full-exam/nclex")).toBe(true);
    expect(isExamPracticeLockedRoute("/full-exam")).toBe(false);
    expect(isExamPracticeLockedRoute("/full-exam/nclex/session-id")).toBe(false);
    expect(isExamPracticeLockedRoute("/dashboard")).toBe(false);
  });

  it("detects immersive full-exam session routes", () => {
    expect(isFullExamSessionRoute("/full-exam/nclex/abc123")).toBe(true);
    expect(isFullExamSessionRoute("/full-exam/nclex/abc123/results")).toBe(true);
    expect(isFullExamSessionRoute("/full-exam/nclex")).toBe(false);
  });

  it("treats a study guide chapter as immersive but not the index", () => {
    expect(isStudyGuideReaderRoute("/nclex/study-guide/cardiac")).toBe(true);
    expect(isStudyGuideReaderRoute("/nclex/study-guide")).toBe(false);
    expect(isStudyGuideReaderRoute("/nclex")).toBe(false);

    expect(isImmersiveAppRoute("/nclex/study-guide/cardiac")).toBe(true);
    expect(isImmersiveAppRoute("/full-exam/nclex/abc123")).toBe(true);
    expect(isImmersiveAppRoute("/dashboard")).toBe(false);
    expect(isImmersiveAppRoute("/readiness/check")).toBe(true);
    expect(isAppShellRoute("/readiness")).toBe(true);
    expect(isImmersiveAppRoute("/readiness")).toBe(false);
  });

  it("gives the study guide the app shell rather than minimal chrome", () => {
    expect(isAppShellRoute("/nclex/study-guide/cardiac")).toBe(true);
    expect(isMinimalChromeRoute("/nclex/study-guide/cardiac")).toBe(false);
    // Either path hides marketing chrome; the shell must not double up.
    expect(hideMarketingChrome("/nclex/study-guide/cardiac")).toBe(true);
    expect(isAppShellRoute("/nclex")).toBe(false);
    expect(isAppShellRoute("/nclex/quick-bites")).toBe(true);
    expect(hideMarketingChrome("/naplex/quick-bites")).toBe(true);
    expect(hideMarketingChrome("/aanp-fnp/quick-bites")).toBe(true);
    expect(isAppShellRoute("/pance/quick-bites")).toBe(true);
    expect(isMinimalChromeRoute("/study-tools/pance/feed")).toBe(true);
    expect(isMinimalChromeRoute("/study-tools/npte-pt/feed")).toBe(true);
    expect(hideMarketingChrome("/study-tools/npte-pt/feed")).toBe(true);
    expect(hideMarketingChrome("/study-tools/pance/feed")).toBe(true);
    expect(isMinimalChromeRoute("/study-tools/nclex/feed")).toBe(true);
    expect(isMinimalChromeRoute("/study-tools/naplex/feed")).toBe(true);
    expect(isMinimalChromeRoute("/study-tools/aanp-fnp/feed")).toBe(true);
    expect(hideMarketingChrome("/study-tools/aanp-fnp/feed")).toBe(true);
    expect(isMinimalChromeRoute("/study-tools/usmle/feed")).toBe(true);
    expect(hideMarketingChrome("/study-tools/usmle/feed")).toBe(true);
  });

  it("treats every exam's reader the same, not just NCLEX", () => {
    // Derived from the guide registry, so a new book gets immersive chrome
    // without another prefix to remember here.
    expect(isStudyGuideReaderRoute("/naplex/study-guide/cardiology")).toBe(true);
    expect(isStudyGuideReaderRoute("/naplex/study-guide")).toBe(false);
    expect(isImmersiveAppRoute("/naplex/study-guide/cardiology")).toBe(true);
    expect(isAppShellRoute("/naplex/study-guide/cardiology")).toBe(true);
    expect(hideMarketingChrome("/naplex/study-guide/cardiology")).toBe(true);
    expect(isStudyGuideReaderRoute("/aanp-fnp/study-guide/exam-strategy")).toBe(true);
    expect(isAppShellRoute("/aanp-fnp/study-guide")).toBe(true);
    expect(isStudyGuideReaderRoute("/pance/study-guide/cardiovascular")).toBe(true);
    expect(isAppShellRoute("/pance/study-guide")).toBe(true);
    expect(hideMarketingChrome("/pance/study-guide/cardiovascular")).toBe(true);

    // A path that is not one of the three Step books stays out of reader chrome.
    expect(isStudyGuideReaderRoute("/usmle/study-guide/anything")).toBe(false);
    expect(isStudyGuideReaderRoute("/usmle/study-guide/step-1")).toBe(false);
    expect(isStudyGuideReaderRoute("/usmle/study-guide/step-1/cardiovascular-mechanisms")).toBe(true);
    expect(isAppShellRoute("/usmle/study-guide/step-1")).toBe(true);
    expect(isImmersiveAppRoute("/usmle/study-guide/step-2-ck/cardiovascular-disease")).toBe(true);
    expect(hideMarketingChrome("/usmle/study-guide/step-3/exam-day")).toBe(true);
  });
});

describe("header board chip", () => {
  it("keeps the saved board on another exam's study guide", () => {
    // The book in the URL is not the primary exam. Nav must not split.
    expect(headerBoardExamSlug("/naplex/study-guide", "nclex")).toBe("nclex");
    expect(headerBoardExamSlug("/naplex/study-guide/calculations", "nclex")).toBe("nclex");
    expect(headerBoardExamSlug("/aanp-fnp/study-guide", "nclex")).toBe("nclex");
    expect(headerBoardExamSlug("/aanp-fnp/study-guide/cardiology", "naplex")).toBe("naplex");
  });

  it("does not invent a board from the path before a preference has loaded", () => {
    expect(headerBoardExamSlug("/aanp-fnp/study-guide/exam-strategy", null)).toBeNull();
    expect(headerBoardExamSlug("/nclex/study-guide/cardiac", null)).toBeNull();
  });

  it("keeps the saved board on dashboard, bank, and full exam", () => {
    expect(headerBoardExamSlug("/dashboard", "nclex")).toBe("nclex");
    expect(headerBoardExamSlug("/question-bank", "naplex")).toBe("naplex");
    expect(headerBoardExamSlug("/full-exam/aanp-fnp", "nclex")).toBe("nclex");
    expect(headerBoardExamSlug("/analytics", "aanp-fnp")).toBe("aanp-fnp");
    expect(headerBoardExamSlug("/dashboard", null)).toBeNull();
    expect(headerBoardExamSlug("/nclex/study-guide", "naplex")).toBe("naplex");
    expect(headerBoardExamSlug("/usmle/study-guide", "nclex")).toBe("nclex");
  });
});

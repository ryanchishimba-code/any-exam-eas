import { describe, expect, it } from "vitest";
import { EXAM_OUTCOME_BOARDS, outcomeBoardForExamSlug, outcomeBoardForFieldId } from "@/lib/learning/exam-outcome/boards";
import { isExamOutcomeCheckInDue } from "@/lib/learning/exam-outcome/eligibility";

const now = new Date("2026-12-16T15:00:00.000Z");

describe("exam outcome check-in eligibility", () => {
  it("stays quiet without a date, on the exam day, and before the exam", () => {
    expect(isExamOutcomeCheckInDue({ now, examDate: null, reported: false })).toBe(false);
    expect(isExamOutcomeCheckInDue({ now, examDate: "2026-12-16", reported: false })).toBe(false);
    expect(isExamOutcomeCheckInDue({ now, examDate: "2026-12-17", reported: false })).toBe(false);
    expect(isExamOutcomeCheckInDue({ now, examDate: "not-a-date", reported: false })).toBe(false);
  });

  it("opens one calendar day after the saved exam date", () => {
    expect(isExamOutcomeCheckInDue({ now, examDate: "2026-12-15", reported: false })).toBe(true);
  });

  it("stays quiet after the sitting is answered or dismissed", () => {
    expect(isExamOutcomeCheckInDue({ now, examDate: "2026-12-15", reported: true })).toBe(false);
  });

  it("does not open from account age alone", () => {
    expect(isExamOutcomeCheckInDue({ now, examDate: null, reported: false })).toBe(false);
  });
});

describe("live outcome boards", () => {
  it("covers the six live boards and leaves MPJE out", () => {
    expect(EXAM_OUTCOME_BOARDS.map((board) => [board.fieldId, board.label])).toEqual([
      ["nursing", "NCLEX"],
      ["usmle", "USMLE"],
      ["pharmacy", "NAPLEX"],
      ["pance", "PANCE"],
      ["aanp-fnp", "AANP FNP"],
      ["npte-pt", "NPTE-PT"],
    ]);
    expect(outcomeBoardForExamSlug("mpje")).toBeNull();
    expect(outcomeBoardForFieldId("mpje")).toBeNull();
  });

  it("folds every USMLE step into the one USMLE board", () => {
    expect(outcomeBoardForFieldId("usmle-step-1")?.fieldId).toBe("usmle");
    expect(outcomeBoardForFieldId("usmle-step-2")?.fieldId).toBe("usmle");
    expect(outcomeBoardForFieldId("usmle-step-3")?.fieldId).toBe("usmle");
    expect(outcomeBoardForFieldId("nursing")?.examSlug).toBe("nclex");
  });
});

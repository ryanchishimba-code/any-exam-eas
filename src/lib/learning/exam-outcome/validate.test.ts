import { describe, expect, it } from "vitest";
import { EXAM_OUTCOME_BOARDS } from "@/lib/learning/exam-outcome/boards";
import { EXAM_OUTCOME, EXAM_OUTCOME_NOTE_MAX } from "@/lib/learning/exam-outcome/kinds";
import { ExamOutcomeRequestError, parseExamOutcomeBody } from "@/lib/learning/exam-outcome/validate";

const now = new Date("2026-12-16T15:00:00.000Z");
const nclex = EXAM_OUTCOME_BOARDS[0]!;

function parse(
  body: unknown,
  savedExamDate: string | null = "2026-12-01"
) {
  return parseExamOutcomeBody(body, { now, savedExamDate, board: nclex });
}

describe("exam outcome request validation", () => {
  it("rejects an unknown result", () => {
    expect(() => parse({ outcome: "maybe" })).toThrow(ExamOutcomeRequestError);
    expect(() => parse({ outcome: "passed" })).toThrow(/Choose how the exam went/);
  });

  it("rejects a check-in before the sitting is one day past", () => {
    expect(() =>
      parse({ source: "check-in", outcome: EXAM_OUTCOME.PASSED, examDate: "2026-12-16" }, "2026-12-16")
    ).toThrow(/not open yet/);
    expect(() =>
      parse({ source: "check-in", outcome: EXAM_OUTCOME.SKIPPED }, null)
    ).toThrow(/No exam date/);
  });

  it("binds a check-in to the saved sitting", () => {
    expect(
      parse({ source: "check-in", outcome: EXAM_OUTCOME.FAILED, examDate: "2026-12-01" })
    ).toMatchObject({
      outcome: "FAILED",
      examDate: "2026-12-01",
      newExamDate: null,
      fieldId: "nursing",
    });
    expect(() =>
      parse({ source: "check-in", outcome: EXAM_OUTCOME.PASSED, examDate: "2026-11-01" })
    ).toThrow(/does not match/);
  });

  it("requires a future new date only when rescheduling", () => {
    expect(() => parse({ source: "settings", outcome: EXAM_OUTCOME.RESCHEDULED })).toThrow(
      /new exam date/
    );
    expect(() =>
      parse({
        source: "settings",
        outcome: EXAM_OUTCOME.RESCHEDULED,
        newExamDate: "2026-12-01",
      })
    ).toThrow(/today or later/);
    expect(() =>
      parse({
        source: "settings",
        outcome: EXAM_OUTCOME.RESCHEDULED,
        examDate: "2026-12-16",
        newExamDate: "2026-12-16",
      })
    ).toThrow(/different exam date/);
    expect(() =>
      parse({ source: "settings", outcome: EXAM_OUTCOME.PASSED, newExamDate: "2026-12-20" })
    ).toThrow(/only for a reschedule/);

    expect(
      parse({
        source: "check-in",
        outcome: EXAM_OUTCOME.RESCHEDULED,
        examDate: "2026-12-01",
        newExamDate: "2026-12-20",
      })
    ).toMatchObject({ outcome: "RESCHEDULED", examDate: "2026-12-01", newExamDate: "2026-12-20" });
  });

  it("lets settings log without a date, and attaches a past saved date when blank", () => {
    expect(
      parse({ source: "settings", outcome: EXAM_OUTCOME.PASSED, examDate: null }, "2027-03-01")
    ).toMatchObject({ examDate: null });
    expect(parse({ source: "settings", outcome: EXAM_OUTCOME.FAILED })).toMatchObject({
      examDate: "2026-12-01",
    });
  });

  it("rejects another board and an oversized note", () => {
    expect(() => parse({ outcome: EXAM_OUTCOME.PASSED, fieldId: "pharmacy" })).toThrow(/Switch to that exam/);
    expect(() =>
      parse({ outcome: EXAM_OUTCOME.PASSED, notes: "a".repeat(EXAM_OUTCOME_NOTE_MAX + 1) })
    ).toThrow(/280/);
    expect(parse({ source: "settings", outcome: EXAM_OUTCOME.PASSED, notes: "  kept  " }).notes).toBe(
      "kept"
    );
  });

  it("rejects a dismiss that is not tied to a sitting", () => {
    expect(() => parse({ source: "settings", outcome: EXAM_OUTCOME.SKIPPED }, null)).toThrow(
      /Nothing to dismiss/
    );
  });
});

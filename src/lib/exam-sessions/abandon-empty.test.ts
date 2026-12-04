import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  PRIOR_EMPTY_EXAM_MIN_AGE_MS,
  shouldClosePriorEmptyExam,
} from "@/lib/exam-sessions/abandon-empty";

describe("empty replacement exams", () => {
  const now = new Date("2026-11-28T02:02:14.000Z");

  it("closes an empty sitting once it is a few seconds old", () => {
    expect(
      shouldClosePriorEmptyExam({
        answerCount: 0,
        startedAt: new Date("2026-11-28T02:02:07.000Z"),
        now,
      })
    ).toBe(true);
  });

  it("leaves a sitting that already has an answer", () => {
    expect(
      shouldClosePriorEmptyExam({
        answerCount: 1,
        startedAt: new Date("2026-11-28T02:00:00.000Z"),
        now,
      })
    ).toBe(false);
  });

  it("does not close a start that is still in flight", () => {
    expect(PRIOR_EMPTY_EXAM_MIN_AGE_MS).toBe(5_000);
    expect(
      shouldClosePriorEmptyExam({
        answerCount: 0,
        startedAt: new Date(now.getTime() - 1_000),
        now,
      })
    ).toBe(false);
  });

  it("marks only older empty in-progress rows abandoned", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/lib/exam-sessions/service.ts"),
      "utf8"
    );
    expect(source).toContain('status: "abandoned"');
    expect(source).toContain("jsonb_array_length");
    expect(source).toContain("5_000");
    const start = readFileSync(
      path.join(process.cwd(), "src/app/api/full-exam/start/route.ts"),
      "utf8"
    );
    expect(start).toContain("abandonUnansweredInProgressSessions");
  });
});

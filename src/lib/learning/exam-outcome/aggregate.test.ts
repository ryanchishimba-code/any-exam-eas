import { describe, expect, it } from "vitest";
import { passRatePercent, summarizeOutcomeCounts } from "@/lib/learning/exam-outcome/aggregate";

describe("exam outcome aggregate", () => {
  it("returns a pass rate only when someone reported a pass or a miss", () => {
    expect(passRatePercent(0, 0)).toBeNull();
    expect(passRatePercent(2, 1)).toBe(66.7);
    expect(passRatePercent(1, 0)).toBe(100);
    expect(passRatePercent(0, 4)).toBe(0);
  });

  it("counts the six boards and leaves rescheduled and skipped out of the rate", () => {
    const boards = summarizeOutcomeCounts([
      { fieldId: "nursing", outcome: "PASSED", count: 3 },
      { fieldId: "nursing", outcome: "FAILED", count: 1 },
      { fieldId: "nursing", outcome: "RESCHEDULED", count: 5 },
      { fieldId: "nursing", outcome: "SKIPPED", count: 2 },
      { fieldId: "usmle-step-1", outcome: "PASSED", count: 2 },
      { fieldId: "usmle-step-3", outcome: "FAILED", count: 2 },
      { fieldId: "mpje", outcome: "PASSED", count: 9 },
      { fieldId: "mystery", outcome: "PASSED", count: 4 },
    ]);

    expect(boards).toHaveLength(6);
    expect(boards.map((board) => board.label)).toEqual([
      "NCLEX",
      "USMLE",
      "NAPLEX",
      "PANCE",
      "AANP FNP",
      "NPTE-PT",
    ]);
    expect(boards[0]).toMatchObject({
      fieldId: "nursing",
      passed: 3,
      failed: 1,
      rescheduled: 5,
      skipped: 2,
      passRate: 75,
    });
    expect(boards[1]).toMatchObject({
      fieldId: "usmle",
      passed: 2,
      failed: 2,
      passRate: 50,
    });
    expect(boards[2]).toMatchObject({ passed: 0, failed: 0, passRate: null });
    expect(JSON.stringify(boards)).not.toMatch(/email|userId|notes|@/i);
  });
});

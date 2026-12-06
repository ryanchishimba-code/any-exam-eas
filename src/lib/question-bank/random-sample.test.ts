import { describe, expect, it, vi } from "vitest";
import { idProbeBetween, pickRandomStartId, sampleQuestionBankRows } from "./random-sample";

const mockRows = [
  { id: "a1", question: "Q1" },
  { id: "b2", question: "Q2" },
  { id: "c3", question: "Q3" },
  { id: "d4", question: "Q4" },
  { id: "e5", question: "Q5" },
];

vi.mock("@/lib/prisma", () => ({
  prisma: {
    questionBankItem: {
      count: vi.fn(async () => mockRows.length),
      findFirst: vi.fn(async ({ skip }: { skip?: number }) => mockRows[skip ?? 0] ?? null),
      findMany: vi.fn(
        async ({
          where,
          take,
        }: {
          where: { AND?: Array<{ id?: { gte?: string; lt?: string } }> };
          take?: number;
        }) => {
          const and = where.AND ?? [];
          const gte = and.find((c) => c.id?.gte)?.id?.gte;
          const lt = and.find((c) => c.id?.lt)?.id?.lt;
          let pool = mockRows;
          if (gte) pool = pool.filter((r) => r.id >= gte);
          if (lt) pool = pool.filter((r) => r.id < lt);
          return pool.slice(0, take ?? pool.length);
        }
      ),
    },
  },
}));

describe("random-sample", () => {
  it("returns all rows when pool is smaller than pull", async () => {
    const rows = await sampleQuestionBankRows({
      where: { fieldId: "aanp-fnp", active: true, qaPassed: true },
      pull: 10,
      total: mockRows.length,
    });
    expect(rows).toHaveLength(mockRows.length);
  });

  it("wraps around when window does not fill pull", async () => {
    const rows = await sampleQuestionBankRows({
      where: { fieldId: "aanp-fnp", active: true, qaPassed: true },
      pull: 4,
      total: mockRows.length,
    });
    expect(rows.length).toBe(4);
  });

  it("does not put a NUL in a probe when the bound ids have different lengths", () => {
    // Live nursing bank on 2026-12-05: min is a 36-char uuid, max is a 20-char
    // w3hard id inserted that morning. The old probe used charCodeAt past the
    // short id, and String.fromCharCode(NaN) is a NUL. Postgres error 22021.
    const minId = "025836c2-2b0d-47d9-a299-bd7034075e15";
    const maxId = "w3hard-20261204-h100";
    const buggy = buggyIdProbe(minId, maxId);
    expect(buggy.includes("\u0000")).toBe(true);
    for (let i = 0; i < 40; i++) {
      const probe = idProbeBetween(minId, maxId);
      expect(probe.includes("\u0000"), probe).toBe(false);
      expect(probe.length).toBeGreaterThan(0);
    }
  });

  it("strips a NUL copied from a question id", () => {
    const probe = idProbeBetween("ab", "ab\u0000c");
    expect(probe.includes("\u0000")).toBe(false);
    expect(probe.length).toBeGreaterThan(0);
  });

  it("pickRandomStartId returns an id from the pool", async () => {
    const id = await pickRandomStartId(
      { fieldId: "aanp-fnp", active: true, qaPassed: true },
      mockRows.length
    );
    expect(id).toBeTruthy();
    expect(mockRows.some((r) => r.id === id)).toBe(true);
  });
});

/** The probe used before this fix. Kept here so the regression stays obvious. */
function buggyIdProbe(minId: string, maxId: string): string {
  const len = Math.max(minId.length, maxId.length);
  let out = "";
  for (let i = 0; i < len; i++) {
    const a = minId.charCodeAt(i) ?? 0;
    const b = maxId.charCodeAt(i) ?? 0;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    out += String.fromCharCode(lo + Math.floor(Math.random() * Math.max(1, hi - lo + 1)));
  }
  return out;
}

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const requireAdminPermission = vi.hoisted(() => vi.fn());
const groupBy = vi.hoisted(() => vi.fn());

vi.mock("@/lib/admin/auth", () => ({
  requireAdminPermission: (...args: unknown[]) => requireAdminPermission(...args),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    examOutcomeReport: {
      groupBy: (...args: unknown[]) => groupBy(...args),
    },
  },
}));

import { GET } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/internal/exam-outcomes/summary", () => {
  it("is admin-only", async () => {
    requireAdminPermission.mockResolvedValue(
      NextResponse.json({ error: "Forbidden" }, { status: 403 })
    );
    const res = await GET();
    expect(res.status).toBe(403);
    expect(requireAdminPermission).toHaveBeenCalledWith("analytics.view_full");
    expect(groupBy).not.toHaveBeenCalled();
  });

  it("returns board counts and a pass rate, with no student identifiers", async () => {
    requireAdminPermission.mockResolvedValue({
      userId: "admin-1",
      email: "admin@example.com",
      role: "admin",
    });
    groupBy.mockResolvedValue([
      { fieldId: "nursing", outcome: "PASSED", _count: { _all: 3 } },
      { fieldId: "nursing", outcome: "FAILED", _count: { _all: 1 } },
      { fieldId: "usmle-step-2", outcome: "PASSED", _count: { _all: 1 } },
    ]);

    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      boards: { fieldId: string; label: string; passed: number; failed: number; passRate: number | null }[];
    };
    expect(body.boards).toHaveLength(6);
    expect(body.boards[0]).toMatchObject({ label: "NCLEX", passed: 3, failed: 1, passRate: 75 });
    expect(body.boards.find((board) => board.fieldId === "usmle")).toMatchObject({
      passed: 1,
      passRate: 100,
    });
    const serialized = JSON.stringify(body);
    expect(serialized).not.toMatch(/email|admin@|userId|notes/i);
    expect(Object.keys(body)).toEqual(["boards"]);
  });
});

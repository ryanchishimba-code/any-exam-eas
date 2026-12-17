import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const requireAuthenticatedApi = vi.hoisted(() => vi.fn());
const getUserExamPreference = vi.hoisted(() => vi.fn());
const getUserEdtechMetadata = vi.hoisted(() => vi.fn());
const setUserExamTestDate = vi.hoisted(() => vi.fn());
const findUnique = vi.hoisted(() => vi.fn());
const findFirst = vi.hoisted(() => vi.fn());
const upsert = vi.hoisted(() => vi.fn());
const create = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api-access", () => ({
  requireAuthenticatedApi: () => requireAuthenticatedApi(),
}));

vi.mock("@/lib/edtech/exam-preference", () => ({
  getUserExamPreference: () => getUserExamPreference(),
}));

vi.mock("@/lib/edtech/user-metadata", () => ({
  getUserEdtechMetadata: () => getUserEdtechMetadata(),
  getExamTestDate: (meta: { examTestDates?: Record<string, string> }, slug: string) =>
    meta.examTestDates?.[slug] ?? null,
  setUserExamTestDate: (...args: unknown[]) => setUserExamTestDate(...args),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    examOutcomeReport: {
      findUnique: (...args: unknown[]) => findUnique(...args),
      findFirst: (...args: unknown[]) => findFirst(...args),
      upsert: (...args: unknown[]) => upsert(...args),
      create: (...args: unknown[]) => create(...args),
    },
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { GET, POST } from "./route";

function authed() {
  requireAuthenticatedApi.mockResolvedValue({ ok: true, userId: "student-1", access: {} });
  getUserExamPreference.mockResolvedValue({ userId: "student-1", examSlug: "nclex" });
  getUserEdtechMetadata.mockResolvedValue({ examTestDates: { nclex: "2020-01-15" } });
  findUnique.mockResolvedValue(null);
  findFirst.mockResolvedValue(null);
  upsert.mockResolvedValue({});
  create.mockResolvedValue({});
  setUserExamTestDate.mockResolvedValue({});
}

beforeEach(() => {
  vi.clearAllMocks();
  authed();
});

describe("GET /api/exam-outcome", () => {
  it("requires a signed-in student", async () => {
    requireAuthenticatedApi.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("says the check-in is due for an unanswered past sitting", async () => {
    const body = await (await GET()).json();
    expect(body).toMatchObject({
      available: true,
      due: true,
      fieldId: "nursing",
      examSlug: "nclex",
      boardLabel: "NCLEX",
      examDate: "2020-01-15",
      latest: null,
    });
  });

  it("stays quiet after that sitting is recorded", async () => {
    findUnique.mockResolvedValue({ id: "row-1" });
    const body = await (await GET()).json();
    expect(body.due).toBe(false);
  });

  it("hides the prompt when the outcome table is not migrated", async () => {
    findUnique.mockRejectedValue({ code: "P2021", message: "ExamOutcomeReport does not exist" });
    const body = await (await GET()).json();
    expect(body).toEqual({ available: false, due: false });
  });
});

describe("POST /api/exam-outcome", () => {
  function post(body: unknown) {
    return POST(
      new Request("http://localhost/api/exam-outcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    );
  }

  it("rejects a missing choice before writing", async () => {
    const res = await post({ outcome: "passed" });
    expect(res.status).toBe(400);
    expect(upsert).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("updates the signed-in student's sitting and nobody else's", async () => {
    const res = await post({
      source: "check-in",
      outcome: "PASSED",
      fieldId: "nursing",
      examDate: "2020-01-15",
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      outcome: "PASSED",
      examDate: "2020-01-15",
      newExamDate: null,
    });
    expect(upsert).toHaveBeenCalledTimes(1);
    const args = upsert.mock.calls[0][0] as {
      where: { userId_fieldId_examDate: { userId: string; fieldId: string; examDate: string } };
      create: { userId: string };
    };
    expect(args.where.userId_fieldId_examDate).toEqual({
      userId: "student-1",
      fieldId: "nursing",
      examDate: "2020-01-15",
    });
    expect(args.create.userId).toBe("student-1");
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects another board", async () => {
    const res = await post({ source: "settings", outcome: "FAILED", fieldId: "pharmacy" });
    expect(res.status).toBe(400);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("saves a reschedule onto the sitting and the student's exam date", async () => {
    const res = await post({
      source: "check-in",
      outcome: "RESCHEDULED",
      examDate: "2020-01-15",
      newExamDate: "2099-04-02",
    });
    expect(res.status).toBe(200);
    expect(setUserExamTestDate).toHaveBeenCalledWith("student-1", "nclex", "2099-04-02");
    const args = upsert.mock.calls[0][0] as { update: { newExamDate: string; outcome: string } };
    expect(args.update).toMatchObject({ outcome: "RESCHEDULED", newExamDate: "2099-04-02" });
  });

  it("rejects a reschedule into the past", async () => {
    const res = await post({
      source: "settings",
      outcome: "RESCHEDULED",
      newExamDate: "2000-01-01",
    });
    expect(res.status).toBe(400);
    expect(setUserExamTestDate).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const loadTodaySetPreview = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api-access", () => ({
  requireStudyApi: async () => ({
    ok: true,
    userId: "user-1",
    access: { hasStudyAccess: true },
  }),
}));

vi.mock("@/lib/edtech/question-bank-scope", async () => {
  const actual = await vi.importActual<typeof import("@/lib/edtech/question-bank-scope")>(
    "@/lib/edtech/question-bank-scope"
  );
  return {
    ...actual,
    enforceQuestionBankFieldAccess: async () => ({ ok: true as const }),
  };
});

vi.mock("@/lib/learning/today-set-plan", () => ({
  loadTodaySetPreview,
}));

import { GET } from "./route";

describe("GET /api/study/daily-set/preview", () => {
  beforeEach(() => {
    loadTodaySetPreview.mockReset();
  });

  it("returns the assigned-set count and size the ring reads", async () => {
    loadTodaySetPreview.mockResolvedValue({
      examSlug: "nclex",
      fieldId: "nursing",
      target: 25,
      size: 25,
      questionsDone: 5,
      reviewCount: 5,
      newCount: 20,
      mixLine: "5 to review · 20 new",
      empty: false,
      limitReached: false,
      streakDays: 0,
    });

    const response = await GET(
      new Request(
        "https://example.test/api/study/daily-set/preview?field=nursing&done=64&tz=America/Chicago"
      )
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    await expect(response.json()).resolves.toMatchObject({
      questionsDone: 5,
      size: 25,
      target: 25,
      mixLine: "5 to review · 20 new",
    });
    expect(loadTodaySetPreview).toHaveBeenCalledWith(
      expect.objectContaining({
        fieldId: "nursing",
        questionsDone: 64,
        timeZone: "America/Chicago",
      })
    );
  });
});

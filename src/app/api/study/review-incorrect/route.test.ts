import { beforeEach, describe, expect, it, vi } from "vitest";

const order: string[] = [];
const countDueMissedReviews = vi.hoisted(() => vi.fn());
const planDueMissedReviews = vi.hoisted(() => vi.fn());
const rememberServedLinks = vi.hoisted(() => vi.fn());
const enforceQuestionBankFieldAccess = vi.hoisted(() => vi.fn());
const loadStillIncorrectBankItemIds = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api-access", () => ({
  requireStudyApi: async () => ({
    ok: true,
    userId: "user-1",
    access: { hasStudyAccess: true, hasPremiumAccess: true },
  }),
}));

vi.mock("@/lib/edtech/question-bank-scope", async () => {
  const actual = await vi.importActual<typeof import("@/lib/edtech/question-bank-scope")>(
    "@/lib/edtech/question-bank-scope"
  );
  return { ...actual, enforceQuestionBankFieldAccess };
});

vi.mock("@/lib/learning/missed-item-review", () => ({
  countDueMissedReviews,
  planDueMissedReviews,
  rememberServedLinks,
}));

vi.mock("@/lib/learning/review-incorrect", () => ({
  loadStillIncorrectBankItemIds,
}));

vi.mock("@/lib/study/usage-limits", () => ({
  checkStudyQuestionUsage: async () => ({ ok: true, allowedCount: 25, plan: "pro" }),
  recordStudyQuestionsServed: async () => undefined,
}));

vi.mock("@/lib/exam-sessions/reveal-guard", () => ({
  omitItemsInActiveExams: async (_userId: string, ids: string[]) => ids,
}));

vi.mock("@/lib/full-exam/load-bank-items-by-ids", () => ({
  loadBankItemsByIds: async () => [
    {
      id: "sibling",
      question: "Which action should the pharmacist take first?",
      options: ["Hold the dose", "Give a snack", "Call the family", "Document only"],
      correctAnswer: "Hold the dose",
      explanation: "Hold the dose until the level is checked.",
      subjectId: "safety",
      itemType: "mcq",
      active: true,
      qaPassed: true,
    },
  ],
}));

import { POST } from "./route";

function dueRequest(body: Record<string, unknown>) {
  return new Request("https://example.test/api/study/review-incorrect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  order.length = 0;
  countDueMissedReviews.mockReset();
  planDueMissedReviews.mockReset();
  rememberServedLinks.mockReset();
  rememberServedLinks.mockResolvedValue(undefined);
  loadStillIncorrectBankItemIds.mockReset();
  enforceQuestionBankFieldAccess.mockReset();
  enforceQuestionBankFieldAccess.mockImplementation(async () => {
    order.push("access");
    return { ok: true as const, fieldId: "pharmacy" };
  });
  countDueMissedReviews.mockImplementation(async () => {
    order.push("count");
    return 4;
  });
  planDueMissedReviews.mockImplementation(async () => {
    order.push("plan");
    return {
      picks: [
        { serveId: "sibling", scheduleItemId: "retired", topicKey: "sepsis" },
        { serveId: "ngn:airway:v1", scheduleItemId: "ngn:airway:v1", topicKey: "airway" },
      ],
    };
  });
});

describe("review incorrect due schedule", () => {
  it("checks field access before a read-only preflight count", async () => {
    const response = await POST(
      dueRequest({ field: "NAPLEX", count: 10, preflight: true, dueSchedule: true })
    );
    expect(response.status).toBe(200);
    expect(order).toEqual(["access", "count"]);
    expect(planDueMissedReviews).not.toHaveBeenCalled();
    expect(rememberServedLinks).not.toHaveBeenCalled();
    expect(countDueMissedReviews).toHaveBeenCalledWith({ userId: "user-1", fieldId: "pharmacy" });
    const body = await response.json();
    expect(body.openQueueTotal).toBe(4);
    expect(body.servedAs).toBeUndefined();
    expect(body.fieldId).toBe("pharmacy");
  });

  it("does not read the due set when access is denied", async () => {
    enforceQuestionBankFieldAccess.mockImplementation(async () => {
      order.push("access");
      return { ok: false as const, response: new Response("no", { status: 403 }) };
    });
    const response = await POST(
      dueRequest({ field: "NAPLEX", count: 10, preflight: true, dueSchedule: true })
    );
    expect(response.status).toBe(403);
    expect(order).toEqual(["access"]);
    expect(countDueMissedReviews).not.toHaveBeenCalled();
    expect(planDueMissedReviews).not.toHaveBeenCalled();
    expect(rememberServedLinks).not.toHaveBeenCalled();
  });

  it("plans the set after access and stores the served sibling link", async () => {
    planDueMissedReviews.mockImplementation(async () => {
      order.push("plan");
      return {
        picks: [{ serveId: "sibling", scheduleItemId: "retired", topicKey: "sepsis" }],
      };
    });
    const response = await POST(
      dueRequest({ field: "NAPLEX", count: 10, dueSchedule: true })
    );
    expect(order[0]).toBe("access");
    expect(order).toContain("plan");
    expect(countDueMissedReviews).not.toHaveBeenCalled();
    expect(planDueMissedReviews).toHaveBeenCalledWith({ userId: "user-1", fieldId: "pharmacy" });
    expect(rememberServedLinks).toHaveBeenCalledTimes(1);
    expect(rememberServedLinks.mock.calls[0]?.[0]).toMatchObject({
      userId: "user-1",
      fieldId: "pharmacy",
      picks: [{ serveId: "sibling", scheduleItemId: "retired", topicKey: "sepsis" }],
    });
    expect(String(rememberServedLinks.mock.calls[0]?.[0].sessionId).length).toBeGreaterThan(8);
    const body = await response.json();
    expect(body.servedAs).toBeUndefined();
    expect(body.reviewSessionId).toBe(rememberServedLinks.mock.calls[0]?.[0].sessionId);
    expect(body.bankItemIds).toContain("sibling");
  });

  it("stores the link under a resumed sitting id", async () => {
    planDueMissedReviews.mockImplementation(async () => ({
      picks: [{ serveId: "sibling", scheduleItemId: "retired", topicKey: "sepsis" }],
    }));
    const response = await POST(
      dueRequest({
        field: "NAPLEX",
        count: 10,
        dueSchedule: true,
        sessionId: "held-sitting",
      })
    );
    expect(response.status).toBe(200);
    expect(rememberServedLinks.mock.calls[0]?.[0].sessionId).toBe("held-sitting");
    const body = await response.json();
    expect(body.reviewSessionId).toBe("held-sitting");
  });

  it("does not store a link when the due launch has no picks", async () => {
    planDueMissedReviews.mockImplementation(async () => {
      order.push("plan");
      return { picks: [] };
    });
    const response = await POST(dueRequest({ field: "NAPLEX", count: 10, dueSchedule: true }));
    expect(response.status).toBe(200);
    expect(rememberServedLinks).not.toHaveBeenCalled();
  });

  it("does not store a link for a pick trimmed before delivery", async () => {
    planDueMissedReviews.mockImplementation(async () => ({
      picks: [
        { serveId: "sibling", scheduleItemId: "retired", topicKey: "sepsis" },
        { serveId: "trimmed", scheduleItemId: "other", topicKey: "fluids" },
      ],
    }));
    const response = await POST(dueRequest({ field: "NAPLEX", count: 10, dueSchedule: true }));
    expect(response.status).toBe(200);
    expect(rememberServedLinks).toHaveBeenCalledTimes(1);
    expect(rememberServedLinks.mock.calls[0]?.[0].picks).toEqual([
      { serveId: "sibling", scheduleItemId: "retired", topicKey: "sepsis" },
    ]);
  });
});

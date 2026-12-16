import { beforeEach, describe, expect, it, vi } from "vitest";

const appendExamAnswer = vi.hoisted(() => vi.fn());
const gradeExamAnswerRecords = vi.hoisted(() => vi.fn());
const gradeExamAnswerRecordsWithDetails = vi.hoisted(() => vi.fn());
const getExamSession = vi.hoisted(() => vi.fn());
const updateExamSessionAnalysis = vi.hoisted(() => vi.fn());
const completeExamSession = vi.hoisted(() => vi.fn());
const persistCompletedSessionAttempts = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api-access", () => ({
  requirePremiumApi: async () => ({
    ok: true,
    userId: "user-1",
    access: { hasPremiumAccess: true },
  }),
}));

vi.mock("@/lib/exam-sessions/service", () => ({
  appendExamAnswer,
  getExamSession,
  updateExamSessionAnalysis,
  completeExamSession,
}));

vi.mock("@/lib/learning/persist-session-attempts", () => ({
  persistCompletedSessionAttempts,
}));

vi.mock("@/lib/exam-sessions/grade-stored-answer", () => ({
  gradeExamAnswerRecords,
  gradeExamAnswerRecordsWithDetails,
  overlayServerRationales: vi.fn(async (analysis: unknown) => analysis),
  weakAreasFromGradedAnswers: vi.fn(() => []),
}));

import { PATCH } from "./route";

const examAnalysis = {
  sessionConfig: { nclexExamMode: true },
  examLock: { lockedThrough: 1 },
};

function patch(body: unknown) {
  return PATCH(
    new Request("https://example.test/api/exam-sessions/sess-1/answer", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: "sess-1" }) }
  );
}

describe("PATCH /api/exam-sessions/[id]/answer", () => {
  beforeEach(() => {
    appendExamAnswer.mockReset();
    gradeExamAnswerRecords.mockReset();
    gradeExamAnswerRecordsWithDetails.mockReset();
    getExamSession.mockReset();
    updateExamSessionAnalysis.mockReset();
    completeExamSession.mockReset();
    persistCompletedSessionAttempts.mockReset();
    gradeExamAnswerRecords.mockImplementation(async (records: { correct: boolean; selected: string }[]) =>
      records.map((record) => ({ ...record, correct: record.selected === "Alpha" }))
    );
    gradeExamAnswerRecordsWithDetails.mockImplementation(
      async (records: { correct: boolean; selected: string }[]) => ({
        graded: records.map((record) => ({
          ...record,
          correct: record.selected === "Alpha",
        })),
        detailsByQuestionId: new Map(),
      })
    );
    persistCompletedSessionAttempts.mockResolvedValue({
      attemptsSaved: 0,
      reviewIncorrectHref: "/review",
    });
    getExamSession.mockResolvedValue({
      id: "sess-1",
      status: "in_progress",
      analysis: {},
      answers: [],
    });
  });

  it("returns ok when complete is retried on an already finished session", async () => {
    getExamSession.mockResolvedValue({
      id: "sess-1",
      status: "completed",
      score: 88,
      examType: "usmle-step-1",
      fieldId: "usmle-step-1",
      questionCount: 10,
      answers: [],
      analysis: {},
    });

    const response = await patch({ complete: true, answers: [], analysis: {} });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      alreadyCompleted: true,
      score: 88,
    });
    expect(gradeExamAnswerRecordsWithDetails).not.toHaveBeenCalled();
    expect(completeExamSession).not.toHaveBeenCalled();
  });

  it("stores the server grade and ignores the client correct flag", async () => {
    appendExamAnswer.mockImplementation(async (_id: string, _user: string, answer: unknown) => [answer]);

    const response = await patch({
      questionIndex: 0,
      questionId: "bank-1",
      selected: "Beta",
      correct: true,
    });

    expect(response.status).toBe(200);
    const saved = appendExamAnswer.mock.calls[0]?.[2] as { correct: boolean; selected: string };
    expect(saved.selected).toBe("Beta");
    expect(saved.correct).toBe(false);
    const body = await response.json();
    expect(body.answers[0].correct).toBe(false);
  });
});

describe("NCLEX exam-mode answer lock", () => {
  beforeEach(() => {
    appendExamAnswer.mockReset();
    gradeExamAnswerRecords.mockReset();
    getExamSession.mockReset();
    updateExamSessionAnalysis.mockReset();
    updateExamSessionAnalysis.mockResolvedValue({ id: "sess-1" });
    gradeExamAnswerRecords.mockImplementation(async (records: { selected: string }[]) =>
      records.map((record) => ({ ...record, correct: false }))
    );
    getExamSession.mockResolvedValue({
      id: "sess-1",
      status: "in_progress",
      analysis: examAnalysis,
      answers: [
        {
          questionIndex: 0,
          questionId: "q0",
          selected: "Alpha",
          correct: true,
          answeredAt: "2026-10-10T00:00:00.000Z",
        },
      ],
    });
  });

  it("rejects a changed answer after the student has moved past it", async () => {
    const response = await patch({
      questionIndex: 0,
      questionId: "q0",
      selected: "Beta",
      correct: true,
    });
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      code: "ANSWER_LOCKED",
      lockedThrough: 1,
    });
    expect(appendExamAnswer).not.toHaveBeenCalled();
  });

  it("still accepts the current item and records Next as a forward lock", async () => {
    appendExamAnswer.mockResolvedValue([{ questionIndex: 1, selected: "Gamma", correct: false }]);
    const saved = await patch({
      questionIndex: 1,
      questionId: "q1",
      selected: "Gamma",
      correct: false,
    });
    expect(saved.status).toBe(200);
    expect(appendExamAnswer).toHaveBeenCalled();

    const advanced = await patch({ lockThrough: 2 });
    expect(advanced.status).toBe(200);
    await expect(advanced.json()).resolves.toEqual({ lockedThrough: 2 });
    expect(updateExamSessionAnalysis).toHaveBeenCalled();
  });

  it("does not lock answers outside NCLEX exam mode", async () => {
    getExamSession.mockResolvedValue({
      id: "sess-1",
      status: "in_progress",
      analysis: { sessionConfig: { nclexExamMode: false } },
      answers: [
        {
          questionIndex: 0,
          questionId: "q0",
          selected: "Alpha",
          correct: true,
          answeredAt: "2026-10-10T00:00:00.000Z",
        },
      ],
    });
    appendExamAnswer.mockResolvedValue([{ questionIndex: 0, selected: "Beta", correct: false }]);
    const response = await patch({
      questionIndex: 0,
      questionId: "q0",
      selected: "Beta",
      correct: false,
    });
    expect(response.status).toBe(200);
    expect(appendExamAnswer).toHaveBeenCalled();
  });
});

describe("live adaptive answer identity", () => {
  beforeEach(() => {
    appendExamAnswer.mockReset();
    gradeExamAnswerRecords.mockReset();
    getExamSession.mockReset();
    updateExamSessionAnalysis.mockReset();
    updateExamSessionAnalysis.mockResolvedValue({ id: "sess-1" });
    gradeExamAnswerRecords.mockImplementation(async (records: { selected: string; questionId?: string }[]) =>
      records.map((record) => ({ ...record, correct: false }))
    );
    getExamSession.mockResolvedValue({
      id: "sess-1",
      status: "in_progress",
      analysis: {
        sessionConfig: { liveAdaptive: true, nclexExamMode: true },
        prefetchedQuestionIds: ["pool-first", "pool-second", "picked-item"],
        examLock: { lockedThrough: 0 },
      },
      answers: [],
    });
  });

  it("stores the picked id instead of the prefetched index", async () => {
    appendExamAnswer.mockImplementation(async (_id: string, _user: string, answer: unknown) => [answer]);
    const response = await patch({
      questionIndex: 0,
      questionId: "picked-item",
      selected: "Alpha",
      servedQuestionIds: ["picked-item"],
    });
    expect(response.status).toBe(200);
    const saved = appendExamAnswer.mock.calls[0]?.[2] as { questionId: string };
    expect(saved.questionId).toBe("picked-item");
    const stored = updateExamSessionAnalysis.mock.calls.at(-1)?.[2] as { servedQuestionIds: string[] };
    expect(stored.servedQuestionIds).toEqual(["picked-item"]);
  });

  it("rejects a served id that was not prefetched", async () => {
    const response = await patch({ servedQuestionIds: ["not-in-pool"] });
    expect(response.status).toBe(400);
    expect(appendExamAnswer).not.toHaveBeenCalled();
    expect(updateExamSessionAnalysis).not.toHaveBeenCalled();
  });
});

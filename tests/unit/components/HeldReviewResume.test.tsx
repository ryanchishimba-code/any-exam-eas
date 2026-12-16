import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StudySessionPlayer } from "@/components/study/StudySessionPlayer";
import type { StudyQuestion, StudySessionState } from "@/lib/questions/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
  usePathname: () => "/question-bank",
  useSearchParams: () => new URLSearchParams(),
}));

const attempts: Array<Record<string, unknown>> = [];

const question: StudyQuestion = {
  id: "1",
  sourceIndex: 0,
  type: "multiple_choice",
  stem: "What comes first?",
  options: ["Hold the dose", "Give the dose"],
  correctAnswers: ["Hold the dose"],
  explanation: "Airway first.",
  bankItemId: "sibling",
};

const nextQuestion: StudyQuestion = {
  ...question,
  id: "2",
  sourceIndex: 1,
  stem: "What comes second?",
  bankItemId: "later",
};

const held: StudySessionState = {
  sessionId: "held-sitting",
  mode: "review_incorrect",
  field: "Nursing",
  subjectId: "safety",
  sourceType: "bank",
  order: ["1", "2"],
  currentIndex: 0,
  answers: {},
  startedAt: "2026-12-16T15:00:00.000Z",
  updatedAt: "2026-12-16T15:00:00.000Z",
};

describe("held review resume", () => {
  beforeEach(() => {
    attempts.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).includes("/api/study/attempt")) {
          attempts.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
          return new Response(JSON.stringify({ ok: true, persisted: true }), { status: 200 });
        }
        if (String(url).includes("/api/study/session/complete")) {
          return new Response(
            JSON.stringify({ ok: true, persisted: true, attemptsSaved: 1 }),
            { status: 200 }
          );
        }
        return new Response("{}", { status: 200 });
      })
    );
  });

  it("saves a sibling answer under the original sitting id", async () => {
    render(
      <StudySessionPlayer
        field="Nursing"
        subjectId="safety"
        questions={[question, nextQuestion]}
        sourceType="bank"
        mode="review_incorrect"
        reviewQueue
        sessionId="brand-new-sitting"
        resume={{ session: held, questions: [question, nextQuestion] }}
      />
    );
    fireEvent.click(await screen.findByRole("button", { name: /Hold the dose/ }));
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => expect(attempts).toHaveLength(1));
    expect(attempts[0]?.sessionId).toBe("held-sitting");
    expect((attempts[0]?.question as { bankItemId?: string } | undefined)?.bankItemId).toBe("sibling");
  });
});

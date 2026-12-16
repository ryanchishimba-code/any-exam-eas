import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CatMockPractice } from "@/components/study/CatMockPractice";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
  usePathname: () => "/study",
  useSearchParams: () => new URLSearchParams(),
}));

const attempts: Array<Record<string, unknown>> = [];

describe("CAT mock attempts", () => {
  beforeEach(() => {
    attempts.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const target = String(url);
        if (target.includes("/api/questions")) {
          return new Response(
            JSON.stringify({
              questions: Array.from({ length: 20 }, (_, index) => ({
                stem: `Stem ${index}`,
                options: ["Hold the dose", "Give the dose"],
                correctAnswer: "Hold the dose",
                explanation: "Airway first.",
                type: "multiple_choice",
              })),
              bankItemIds: Array.from({ length: 20 }, (_, index) => `bank-${index}`),
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (target.includes("/api/study/attempt")) {
          attempts.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
          return new Response(JSON.stringify({ ok: true, persisted: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("{}", { status: 404 });
      })
    );
  });

  it("sends one session id for the sitting", async () => {
    render(<CatMockPractice />);
    const start = await screen.findByRole("button", { name: "Start adaptive mock" });
    await waitFor(() => expect(start).toBeEnabled());
    fireEvent.click(start);
    const choice = await screen.findByRole("button", { name: /Hold the dose/ });
    fireEvent.click(choice);
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    fireEvent.click(screen.getByRole("button", { name: "1" }));
    await waitFor(() => expect(attempts).toHaveLength(1));
    expect(typeof attempts[0]?.sessionId).toBe("string");
    expect(String(attempts[0]?.sessionId).length).toBeGreaterThan(8);
    expect(attempts[0]?.timeZone).toBeTruthy();
  });
});

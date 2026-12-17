import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExamOutcomeCheckInCard } from "@/components/dashboard/ExamOutcomeCheckInCard";

const refresh = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

describe("ExamOutcomeCheckInCard", () => {
  beforeEach(() => {
    refresh.mockReset();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("offers four large actions and records a pass in one tap", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    } as Response);

    render(
      <ExamOutcomeCheckInCard fieldId="pharmacy" boardLabel="NAPLEX" examDate="2026-12-01" />
    );

    expect(screen.getByRole("heading", { name: "Did you pass?" })).toHaveClass("text-[20px]");
    expect(screen.getByText(/NAPLEX · Tuesday, December 1, 2026/)).toHaveClass("text-[16px]");
    const actions = screen.getAllByRole("button");
    expect(actions.map((button) => button.textContent)).toEqual([
      "Passed",
      "Didn't pass",
      "Rescheduled",
      "Not now",
    ]);
    for (const button of actions) expect(button).toHaveClass("min-h-12");

    fireEvent.click(screen.getByRole("button", { name: "Passed" }));

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      source: "check-in",
      fieldId: "pharmacy",
      outcome: "PASSED",
      examDate: "2026-12-01",
      newExamDate: null,
    });
    expect(screen.queryByRole("heading", { name: "Did you pass?" })).not.toBeInTheDocument();
  });

  it("asks for a new date before saving a reschedule", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    } as Response);

    render(<ExamOutcomeCheckInCard fieldId="pance" boardLabel="PANCE" examDate="2026-11-02" />);
    fireEvent.click(screen.getByRole("button", { name: "Rescheduled" }));
    expect(fetch).not.toHaveBeenCalled();

    const date = screen.getByLabelText("New exam date");
    expect(date).toHaveClass("min-h-12", "text-[16px]");
    fireEvent.change(date, { target: { value: "2027-02-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Save date" }));

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0]![1]?.body));
    expect(body).toMatchObject({
      outcome: "RESCHEDULED",
      examDate: "2026-11-02",
      newExamDate: "2027-02-10",
      fieldId: "pance",
    });
  });

  it("keeps the card up when the save fails", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Could not save that." }),
    } as Response);

    render(<ExamOutcomeCheckInCard fieldId="npte-pt" boardLabel="NPTE-PT" examDate="2026-10-01" />);
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save that.");
    expect(screen.getByRole("heading", { name: "Did you pass?" })).toBeInTheDocument();
  });
});

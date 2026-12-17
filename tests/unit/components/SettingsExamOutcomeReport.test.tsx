import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsExamOutcomeReport } from "@/components/settings/SettingsExamOutcomeReport";
import type { ExamOutcomeStatus } from "@/lib/learning/exam-outcome/types";

const refresh = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

const quiet: ExamOutcomeStatus = {
  due: false,
  fieldId: "usmle",
  examSlug: "usmle",
  boardLabel: "USMLE",
  examDate: "2027-06-01",
  latest: null,
};

describe("SettingsExamOutcomeReport", () => {
  beforeEach(() => {
    refresh.mockReset();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("is available when no past exam date is waiting on the dashboard", () => {
    render(<SettingsExamOutcomeReport initial={quiet} />);
    expect(screen.getByRole("heading", { name: "Exam result" })).toBeInTheDocument();
    expect(screen.getByText(/Record how USMLE went/)).toBeInTheDocument();
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    for (const name of ["Passed", "Didn't pass", "Rescheduled"]) {
      expect(screen.getByRole("button", { name })).toHaveClass("min-h-12", "text-[16px]");
    }
  });

  it("saves a result with an optional note", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    } as Response);

    render(<SettingsExamOutcomeReport initial={quiet} />);
    fireEvent.click(screen.getByRole("button", { name: "Didn't pass" }));
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Sat in June." } });
    fireEvent.click(screen.getByRole("button", { name: "Save result" }));

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0]![1]?.body));
    expect(body).toMatchObject({
      source: "settings",
      fieldId: "usmle",
      outcome: "FAILED",
      notes: "Sat in June.",
      newExamDate: null,
    });
    expect(await screen.findByText("Last saved: Didn't pass.")).toBeInTheDocument();
  });

  it("requires a new date before saving a reschedule", async () => {
    render(<SettingsExamOutcomeReport initial={quiet} />);
    fireEvent.click(screen.getByRole("button", { name: "Rescheduled" }));
    const save = screen.getByRole("button", { name: "Save result" });
    fireEvent.submit(save.closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose the new exam date.");
    expect(fetch).not.toHaveBeenCalled();
  });
});

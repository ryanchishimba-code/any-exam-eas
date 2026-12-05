import { describe, expect, it } from "vitest";
import { examQuestionToStudy } from "./prepare";
import { matrixAllRowsAnswered, requiredSelectionCount } from "./required-selections";
import { parseMatrixLayout } from "./ngn-structures";

describe("matrix submit gate", () => {
  it("is ready when every row is answered even if the key count differs", () => {
    const question = examQuestionToStudy(
      {
        type: "matrix",
        question: "For each finding, choose a column.",
        options: [],
        correctAnswer: "Fever|||Yes;;Cough|||No",
        chartData: {
          kind: "matrix",
          rows: ["Fever", "Cough", "Pain"],
          columns: ["Yes", "No"],
        },
        explanation: "Two of the three rows are keyed.",
      },
      0,
      { shuffleOptions: false }
    );
    const layout = parseMatrixLayout(question);
    expect(layout.rows).toHaveLength(3);
    expect(requiredSelectionCount(question)).toBe(2);
    const selected = layout.rows.map((row) => `${row}|||${layout.columns[0]}`);
    expect(selected.length).not.toBe(requiredSelectionCount(question));
    expect(matrixAllRowsAnswered(question, selected.slice(0, -1))).toBe(false);
    expect(matrixAllRowsAnswered(question, selected)).toBe(true);
  });

  it("does not treat a missing matrix as answered when nothing is selected", () => {
    expect(
      matrixAllRowsAnswered(
        { chartData: { kind: "matrix", rows: [], columns: [] }, options: [] },
        []
      )
    ).toBe(false);
  });
});

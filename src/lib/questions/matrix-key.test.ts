import { describe, expect, it } from "vitest";
import { bankItemToRawQuestion } from "@/lib/exam-prep/ngn-bank-bridge";
import { gradeStudySelection } from "@/lib/exam-sessions/grade-stored-answer";
import { applyRevealedAnswer } from "@/lib/questions/apply-revealed-answer";
import { splitMatrixCorrectAnswers } from "@/lib/questions/multi-answer";
import { examQuestionToStudy, isAnswerCorrect } from "@/lib/questions/prepare";
import type { BankItem } from "@/lib/question-bank";

/**
 * Keys and labels copied from live (and one unserved) QuestionBankItem rows.
 * Comma-joined keys are the format on 8 of the 10 served matrix items.
 * The `;;` key is the format on the other 2. Row text such as
 * "White blood cell count of 12,000/mm³" and "Measles, mumps, and rubella (MMR) vaccine"
 * is stored on the item, so a comma is not always a cell separator.
 */
const DELEGATION_KEY =
  "Collect a stool sample from a stable client|||Assistive personnel,Give IV push morphine|||Registered nurse,Teach a new ostomy|||Registered nurse,Irrigate a new colostomy for the first time|||Registered nurse";

const MAGNESIUM_KEY =
  "RR 16/min|||Expected/acceptable;;Absent patellar reflexes|||Requires immediate follow-up;;Urine output 85 mL over 4 h|||Requires immediate follow-up;;Serum Mg 9.6 mg/dL|||Requires immediate follow-up;;Creatinine 1.3 mg/dL|||Requires immediate follow-up";

const ISOLATION_KEY =
  "Measles|||Airborne,Influenza|||Droplet,C. difficile|||Contact,Closed ankle fracture|||Standard";

const MMR_KEY = "and rubella (MMR) vaccine|||Not indicated,Influenza vaccine|||Indicated";

const PLATELET_KEY = "000/mm³|||Not indicated,Hemoglobin 10.5 g/dL|||Indicated";

function matrixItem(
  id: string,
  correctAnswer: string,
  rows: string[],
  columns: string[]
): BankItem {
  const options = rows.flatMap((row) => columns.map((column) => `${row}|||${column}`));
  return {
    id,
    question: "For each finding, choose the matching column.",
    options,
    correctAnswer,
    explanation: "Each row has one keyed column.",
    itemType: "ngn_matrix",
    ngnPayload: { kind: "matrix", rows, columns, rowHeader: "Finding" },
  };
}

function prepare(item: BankItem) {
  return examQuestionToStudy(bankItemToRawQuestion(item, 0), 0, { shuffleOptions: false });
}

describe("matrix keys stored in the bank", () => {
  it("grades a live comma-joined delegation key when the student picks those cells", () => {
    const study = prepare(
      matrixItem(
        "2f9e379e-93cd-45d6-88f3-dedc27f8949a",
        DELEGATION_KEY,
        [
          "Collect a stool sample from a stable client",
          "Give IV push morphine",
          "Teach a new ostomy",
          "Irrigate a new colostomy for the first time",
        ],
        ["Assistive personnel", "Registered nurse"]
      )
    );
    expect(study.correctAnswers).toEqual([
      "Collect a stool sample from a stable client|||Assistive personnel",
      "Give IV push morphine|||Registered nurse",
      "Teach a new ostomy|||Registered nurse",
      "Irrigate a new colostomy for the first time|||Registered nurse",
    ]);
    expect(isAnswerCorrect(study, study.correctAnswers)).toBe(true);
    expect(gradeStudySelection(study, JSON.stringify(study.correctAnswers))).toBe(true);
    const missed = [...study.correctAnswers];
    missed[1] = "Give IV push morphine|||Assistive personnel";
    expect(isAnswerCorrect(study, missed)).toBe(false);
    expect(gradeStudySelection(study, JSON.stringify(missed))).toBe(false);
  });

  it("still grades a live ;; magnesium key", () => {
    const study = prepare(
      matrixItem(
        "cmvnxagpu0001jsv90u57yw7a",
        MAGNESIUM_KEY,
        [
          "RR 16/min",
          "Absent patellar reflexes",
          "Urine output 85 mL over 4 h",
          "Serum Mg 9.6 mg/dL",
          "Creatinine 1.3 mg/dL",
        ],
        ["Requires immediate follow-up", "Expected/acceptable"]
      )
    );
    expect(study.correctAnswers).toEqual([
      "RR 16/min|||Expected/acceptable",
      "Absent patellar reflexes|||Requires immediate follow-up",
      "Urine output 85 mL over 4 h|||Requires immediate follow-up",
      "Serum Mg 9.6 mg/dL|||Requires immediate follow-up",
      "Creatinine 1.3 mg/dL|||Requires immediate follow-up",
    ]);
    expect(gradeStudySelection(study, JSON.stringify(study.correctAnswers))).toBe(true);
    expect(gradeStudySelection(study, MAGNESIUM_KEY)).toBe(true);
  });

  it("keeps the C. in a live comma-joined isolation key", () => {
    const study = prepare(
      matrixItem(
        "dda14ca7-2feb-45b2-b19c-460fc410fac9",
        ISOLATION_KEY,
        ["Measles", "Influenza", "C. difficile", "Closed ankle fracture"],
        ["Airborne", "Droplet", "Contact", "Standard"]
      )
    );
    expect(study.correctAnswers).toContain("C. difficile|||Contact");
    expect(isAnswerCorrect(study, study.correctAnswers)).toBe(true);
    expect(gradeStudySelection(study, JSON.stringify(study.correctAnswers))).toBe(true);
  });

  it("does not split a comma that belongs to a longer unused row label", () => {
    const rows = [
      "Influenza vaccine",
      "Measles, mumps, and rubella (MMR) vaccine",
      "Varicella vaccine",
      "Human papillomavirus (HPV) vaccine",
      "and rubella (MMR) vaccine",
    ];
    const columns = ["Indicated", "Not indicated"];
    const study = prepare(matrixItem("cmrmt9cah000p1y3j7zyu6216", MMR_KEY, rows, columns));
    expect(study.correctAnswers).toEqual([
      "and rubella (MMR) vaccine|||Not indicated",
      "Influenza vaccine|||Indicated",
    ]);
    expect(isAnswerCorrect(study, study.correctAnswers)).toBe(true);

    const commaCell = "Measles, mumps, and rubella (MMR) vaccine|||Not indicated";
    const joined = `${commaCell},Influenza vaccine|||Indicated`;
    const cells = rows.flatMap((row) => columns.map((column) => `${row}|||${column}`));
    expect(splitMatrixCorrectAnswers(joined, cells)).toEqual([
      commaCell,
      "Influenza vaccine|||Indicated",
    ]);
    expect(joined.split(",")).not.toContain(commaCell);
  });

  it("keeps 12,000 and 150,000 inside the cell when that label is the key", () => {
    const rows = [
      "Hemoglobin 10.5 g/dL",
      "Platelets 150,000/mm³",
      "Fasting glucose 95 mg/dL",
      "Urine protein trace",
      "000/mm³",
    ];
    const columns = ["Indicated", "Not indicated"];
    const study = prepare(matrixItem("cmrmu45w000i91y3j1zpjdc2n", PLATELET_KEY, rows, columns));
    expect(study.correctAnswers).toEqual([
      "000/mm³|||Not indicated",
      "Hemoglobin 10.5 g/dL|||Indicated",
    ]);

    const wbc = "White blood cell count of 12,000/mm³|||Indicated";
    const glucose = "Blood glucose level of 180 mg/dL|||Not indicated";
    const wbcRows = [
      "Blood glucose level of 180 mg/dL",
      "Calcium level of 7.0 mg/dL",
      "White blood cell count of 12,000/mm³",
      "Serum albumin level of 3.2 g/dL",
    ];
    const wbcCells = wbcRows.flatMap((row) => ["Indicated", "Not indicated"].map((column) => `${row}|||${column}`));
    expect(splitMatrixCorrectAnswers(`${wbc},${glucose}`, wbcCells)).toEqual([wbc, glucose]);

    const platelets = "Platelets 150,000/mm³|||Indicated";
    const cells = rows.flatMap((row) => columns.map((column) => `${row}|||${column}`));
    expect(splitMatrixCorrectAnswers(`${platelets},000/mm³|||Not indicated`, cells)).toEqual([
      platelets,
      "000/mm³|||Not indicated",
    ]);
  });

  it("accepts either delimiter when a reveal puts the key back on the question", () => {
    const study = prepare(
      matrixItem(
        "2f9e379e-93cd-45d6-88f3-dedc27f8949a",
        DELEGATION_KEY,
        [
          "Collect a stool sample from a stable client",
          "Give IV push morphine",
          "Teach a new ostomy",
          "Irrigate a new colostomy for the first time",
        ],
        ["Assistive personnel", "Registered nurse"]
      )
    );
    const fromComma = applyRevealedAnswer(study, {
      correctAnswer: DELEGATION_KEY,
      explanation: study.explanation,
    });
    const fromSemi = applyRevealedAnswer(study, {
      correctAnswer: study.correctAnswers.join(";;"),
      explanation: study.explanation,
    });
    expect(fromComma.correctAnswers).toEqual(study.correctAnswers);
    expect(fromSemi.correctAnswers).toEqual(study.correctAnswers);
    expect(isAnswerCorrect(fromComma, fromComma.correctAnswers)).toBe(true);
  });
});

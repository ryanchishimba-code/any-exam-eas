import { describe, expect, it } from "vitest";
import {
  QUESTION_FAMILY_META_KEY,
  questionFamilyKey,
  selectPickerQuestionsByFamily,
  takeQuestionsByFamily,
} from "./question-family";

type Row = { id: string; curationMeta?: Record<string, unknown> | null };

function row(id: string, family?: string | null): Row {
  if (family === undefined) return { id, curationMeta: undefined };
  return { id, curationMeta: { [QUESTION_FAMILY_META_KEY]: family } };
}

describe("question family selection", () => {
  it("reads the curation_meta family key and does not serve two from that family while another is available", () => {
    expect(QUESTION_FAMILY_META_KEY).toBe("family");
    const pool = [
      row("a1", "sepsis"),
      row("a2", "sepsis"),
      row("b1", "stroke"),
      row("c1", "falls"),
    ];

    const picked = takeQuestionsByFamily(pool, 2, new Set());

    expect(picked.map((item) => item.id)).toEqual(["a1", "b1"]);
    expect(new Set(picked.map((item) => questionFamilyKey(item))).size).toBe(2);
  });

  it("allows a family to repeat after every available family has been seen", () => {
    const pool = [row("a1", "sepsis"), row("a2", "sepsis"), row("b1", "stroke")];

    const withinPool = takeQuestionsByFamily(pool, 3, new Set());
    expect(withinPool.map((item) => item.id)).toEqual(["a1", "b1", "a2"]);

    const afterHistory = takeQuestionsByFamily(pool, 2, new Set(["sepsis", "stroke"]));
    expect(afterHistory.map((item) => item.id)).toEqual(["a1", "a2"]);
    expect(questionFamilyKey(afterHistory[0]!)).toBe(questionFamilyKey(afterHistory[1]!));

    const headroom = takeQuestionsByFamily(pool, 2, new Set(), 3);
    expect(headroom.map((item) => item.id)).toEqual(["a1", "b1"]);
  });

  it("treats a null family as a singleton keyed by question id", () => {
    const pool = [
      row("q1", null),
      { id: "q2", curationMeta: null },
      row("q3", ""),
      row("q4", "   "),
      row("q5", "dup"),
      row("q6", "dup"),
    ];

    expect(questionFamilyKey(pool[0]!)).toBe("q1");
    expect(questionFamilyKey(pool[1]!)).toBe("q2");
    expect(questionFamilyKey(pool[2]!)).toBe("q3");
    expect(questionFamilyKey(pool[3]!)).toBe("q4");
    expect(questionFamilyKey({ id: "q5", curationMeta: { family: "dup" } })).toBe("dup");

    const picked = takeQuestionsByFamily(pool, 5, new Set());
    expect(picked.map((item) => item.id)).toEqual(["q1", "q2", "q3", "q4", "q5"]);

    const seenSingleton = takeQuestionsByFamily(
      [row("q1", null), { id: "q2", curationMeta: undefined }],
      2,
      new Set(["q1"])
    );
    expect(seenSingleton.map((item) => item.id)).toEqual(["q2", "q1"]);
  });

  it("applies the no-two-from-one-family rule to NAPLEX and leaves an untagged board unchanged", () => {
    const naplex = [
      row("n1", "alligation"),
      row("n2", "alligation"),
      row("n3", "kinetics"),
      row("n4", null),
    ];
    const picked = selectPickerQuestionsByFamily({
      fieldId: "pharmacy",
      items: naplex,
      limit: 3,
      seen: {
        keys: new Set(["alligation", "n4"]),
        familyLabels: ["alligation"],
      },
    });
    expect(picked.map((item) => item.id)).toEqual(["n3", "n4", "n1"]);
    expect(picked.filter((item) => questionFamilyKey(item) === "alligation")).toHaveLength(1);

    const untagged = [
      { id: "u1", curationMeta: null },
      { id: "u2" },
      { id: "u3", curationMeta: { family: "   " } },
    ];
    const same = selectPickerQuestionsByFamily({
      fieldId: "usmle-step-2",
      items: untagged,
      limit: 2,
      seen: { keys: new Set(["u1"]), familyLabels: [] },
    });
    expect(same).toBe(untagged);

    const taggedOtherBoard = [
      row("p1", "asthma"),
      row("p2", "asthma"),
      row("p3", "diabetes"),
    ];
    const other = selectPickerQuestionsByFamily({
      fieldId: "pance",
      items: taggedOtherBoard,
      limit: 2,
      seen: null,
    });
    expect(other.map((item) => item.id)).toEqual(["p1", "p3"]);
  });

  it("keeps NCLEX id-keyed families when the row has no stored family", () => {
    const items = [row("q1", null), row("q2", null)];
    const picked = selectPickerQuestionsByFamily({
      fieldId: "nursing",
      items,
      limit: 2,
      seen: { keys: new Set(["q1"]), familyLabels: [] },
    });
    expect(picked.map((item) => item.id)).toEqual(["q2", "q1"]);
  });
});

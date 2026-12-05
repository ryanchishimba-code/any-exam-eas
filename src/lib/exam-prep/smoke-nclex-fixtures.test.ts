import { describe, expect, it } from "vitest";
import { filterBankItemsForServe } from "@/lib/exam-prep/prepare-bank-session";
import { smokeNclexFixtureItems } from "./smoke-nclex-fixtures";

describe("smoke NCLEX fixtures", () => {
  it("fills a 25-question mixed session that passes the serve gate", () => {
    const items = smokeNclexFixtureItems(25);
    expect(items).toHaveLength(25);
    expect(new Set(items.map((item) => item.question)).size).toBe(25);
    expect(filterBankItemsForServe("nursing", items)).toHaveLength(25);
    expect(items.every((item) => item.subjectId === "pharmacology-nursing")).toBe(true);
  });
});

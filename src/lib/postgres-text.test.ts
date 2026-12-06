import { describe, expect, it } from "vitest";
import { stripNul, stripNulList } from "./postgres-text";

describe("stripNul", () => {
  it("leaves ordinary question text unchanged", () => {
    expect(stripNul("Which finding requires a follow-up?")).toBe(
      "Which finding requires a follow-up?"
    );
  });

  it("removes a 0x00 byte from a question payload", () => {
    expect(stripNul("stem\u0000tail")).toBe("stemtail");
    expect(stripNul("\u0000")).toBe("");
  });

  it("drops emptied entries from a list", () => {
    expect(stripNulList(["pharmacology\u0000", "\u0000", " cardiac "])).toEqual([
      "pharmacology",
      "cardiac",
    ]);
  });
});

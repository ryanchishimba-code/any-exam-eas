import { describe, expect, it } from "vitest";
import { searchParamsContainNul } from "./reject-nul-query";

describe("searchParamsContainNul", () => {
  it("rejects a null byte in a value or a key", () => {
    expect(searchParamsContainNul(new URLSearchParams("field=nursing"))).toBe(false);
    const value = new URLSearchParams();
    value.set("subjectId", "cardio\u0000");
    expect(searchParamsContainNul(value)).toBe(true);
    const key = new URLSearchParams();
    key.append("fie\u0000ld", "nursing");
    expect(searchParamsContainNul(key)).toBe(true);
  });
});

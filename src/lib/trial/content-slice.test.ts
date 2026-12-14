import { describe, expect, it } from "vitest";
import { TRIAL_ACCESS_FRACTION } from "@/lib/billing-config";
import { trialSliceCount, trialUnlockedIds } from "@/lib/trial/content-slice";

describe("trial content slice", () => {
  it("uses one 30% fraction and rounds up", () => {
    expect(TRIAL_ACCESS_FRACTION).toBe(0.3);
    expect(trialSliceCount(0)).toBe(0);
    expect(trialSliceCount(-4)).toBe(0);
    expect(trialSliceCount(1)).toBe(1);
    expect(trialSliceCount(3)).toBe(1);
    expect(trialSliceCount(10)).toBe(3);
    expect(trialSliceCount(20)).toBe(6);
    expect(trialSliceCount(24)).toBe(8);
    expect(trialSliceCount(25)).toBe(8);
    expect(trialSliceCount(200)).toBe(60);
  });

  it("keeps a pinned sample by replacing the last slot when it falls outside the prefix", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];
    expect(trialUnlockedIds(ids, "c")).toEqual(["a", "b", "c"]);
    expect(trialUnlockedIds(ids, "j")).toEqual(["a", "b", "j"]);
    expect(trialUnlockedIds(ids, "missing")).toEqual(["a", "b", "c"]);
    expect(trialUnlockedIds(ids)).toEqual(["a", "b", "c"]);
  });

  it("returns the same ids on every call", () => {
    const ids = Array.from({ length: 18 }, (_, index) => `ep${index + 1}`);
    const first = trialUnlockedIds(ids, "ep3");
    expect(trialUnlockedIds(ids, "ep3")).toEqual(first);
    expect(first).toContain("ep3");
  });
});

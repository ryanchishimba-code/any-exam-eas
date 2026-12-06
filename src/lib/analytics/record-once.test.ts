import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  conversionEvent: {
    findFirst: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { CONVERSION_EVENTS } from "./conversion-types";
import { clearRecordedConversionsForTests, recordConversionOnce } from "./record-once";

describe("recordConversionOnce", () => {
  beforeEach(() => {
    clearRecordedConversionsForTests();
    prismaMock.conversionEvent.findFirst.mockReset();
    prismaMock.conversionEvent.create.mockReset();
  });

  it("inserts the first event for a user and skips the next one", async () => {
    prismaMock.conversionEvent.findFirst.mockResolvedValueOnce(null);
    prismaMock.conversionEvent.create.mockResolvedValue({ id: "evt_1" });

    const first = await recordConversionOnce({
      userId: "user_1",
      eventName: CONVERSION_EVENTS.TRIAL_STARTED,
      properties: { plan_type: "trial" },
    });
    const second = await recordConversionOnce({
      userId: "user_1",
      eventName: CONVERSION_EVENTS.TRIAL_STARTED,
      properties: { plan_type: "trial" },
    });

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(prismaMock.conversionEvent.create).toHaveBeenCalledTimes(1);
  });

  it("does not insert when the row is already stored", async () => {
    prismaMock.conversionEvent.findFirst.mockResolvedValue({ id: "evt_existing" });
    const wrote = await recordConversionOnce({
      userId: "user_2",
      eventName: CONVERSION_EVENTS.CAP_HIT,
      properties: { limit: 100 },
    });
    expect(wrote).toBe(false);
    expect(prismaMock.conversionEvent.create).not.toHaveBeenCalled();
  });
});

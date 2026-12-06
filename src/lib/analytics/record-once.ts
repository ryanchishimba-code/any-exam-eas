import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { ConversionEventName } from "./conversion-types";

const recorded = new Set<string>();
const pending = new Set<string>();

function onceKey(userId: string, eventName: string): string {
  return `${userId}\0${eventName}`;
}

function plainProperties(
  input: Record<string, unknown> | undefined
): Prisma.InputJsonValue {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(input ?? {})) {
    if (typeof value === "string") out[key] = value.slice(0, 120);
    else if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    else if (typeof value === "boolean") out[key] = value;
  }
  return out;
}

/** One row per user and event name. A repeat call does not insert again. */
export async function recordConversionOnce(input: {
  userId: string;
  eventName: ConversionEventName;
  properties?: Record<string, unknown>;
}): Promise<boolean> {
  const userId = input.userId.trim();
  if (!userId) return false;
  const key = onceKey(userId, input.eventName);
  if (recorded.has(key) || pending.has(key)) return false;
  pending.add(key);
  try {
    const existing = await prisma.conversionEvent.findFirst({
      where: { userId, eventName: input.eventName },
      select: { id: true },
    });
    if (existing) {
      recorded.add(key);
      return false;
    }
    await prisma.conversionEvent.create({
      data: {
        userId,
        eventName: input.eventName,
        properties: plainProperties(input.properties),
        source: "server",
      },
    });
    recorded.add(key);
    return true;
  } catch {
    return false;
  } finally {
    pending.delete(key);
  }
}

export function clearRecordedConversionsForTests(): void {
  recorded.clear();
  pending.clear();
}

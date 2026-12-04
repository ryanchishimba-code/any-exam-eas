/**
 * One unfolding case, whether the row stores setId/stepIndex (published
 * catalog) or caseGroupId/caseStep (question-bank exam rows).
 */
import type { BankItem } from "@/lib/question-bank";

function payloadOf(item: BankItem): Record<string, unknown> | null {
  const payload = item.ngnPayload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  return payload;
}

function textId(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function stepNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Group id for a multi-step case. Standalone items return null. */
export function sequentialSetId(item: BankItem): string | null {
  const payload = payloadOf(item);
  if (!payload) return null;
  const setId = textId(payload.setId) ?? textId(payload.caseGroupId);
  if (!setId) return null;
  const step = stepNumber(payload.stepIndex) ?? stepNumber(payload.caseStep);
  if (payload.kind === "sequential" || step != null) return setId;
  return null;
}

/** 1-based step inside a case. Null when this row is not a case step. */
export function sequentialStepIndex(item: BankItem): number | null {
  const payload = payloadOf(item);
  if (!payload || !sequentialSetId(item)) return null;
  return stepNumber(payload.stepIndex) ?? stepNumber(payload.caseStep);
}

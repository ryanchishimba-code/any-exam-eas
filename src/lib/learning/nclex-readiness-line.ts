/** What the practice score measures. Not a pass prediction. */

export const NCLEX_READINESS_MEASURE_LINE =
  "Based on your answers so far, by client-need area.";

/**
 * One measure line per board. The percent stays off until the shared engine
 * has enough answers in every blueprint area.
 */
export function readinessMeasureLine(examSlug: string, fieldId?: string | null): string {
  switch (examSlug) {
    case "nclex":
      return NCLEX_READINESS_MEASURE_LINE;
    case "usmle": {
      const field = (fieldId ?? "").toLowerCase();
      if (field.includes("step-1") || field.includes("step1")) {
        return "Based on your answers so far, by Step 1 content area.";
      }
      if (field.includes("step-3") || field.includes("step3")) {
        return "Based on your answers so far, by Step 3 content area.";
      }
      return "Based on your answers so far, by Step 2 CK content area.";
    }
    case "naplex":
      return "Based on your answers so far, by NAPLEX content domain.";
    case "pance":
      return "Based on your answers so far, by PANCE content category.";
    case "aanp-fnp":
      return "Based on your answers so far, by AANP FNP domain.";
    case "npte-pt":
      return "Based on your answers so far, by NPTE-PT content area.";
    case "mpje":
      return "Based on your answers so far, by MPJE competency area.";
    default:
      return "Based on your answers so far, by content area.";
  }
}

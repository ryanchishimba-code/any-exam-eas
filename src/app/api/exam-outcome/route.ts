import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { isExamOutcomeSchemaGap } from "@/lib/learning/exam-outcome/schema-gap";
import { ExamOutcomeRequestError } from "@/lib/learning/exam-outcome/validate";
import { readExamOutcomeStatus, submitExamOutcome } from "@/lib/learning/exam-outcome/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function unavailable() {
  return NextResponse.json({ available: false, due: false }, { status: 200 });
}

/** Whether the signed-in student's check-in is due, plus their own latest report. */
export async function GET() {
  const { requireAuthenticatedApi } = await import("@/lib/api-access");
  const authResult = await requireAuthenticatedApi();
  if (!authResult.ok) return authResult.response;

  try {
    const read = await readExamOutcomeStatus(authResult.userId);
    if (!read.available) return unavailable();
    if (!read.status) {
      return NextResponse.json({
        available: true,
        due: false,
        fieldId: null,
        examSlug: null,
        boardLabel: null,
        examDate: null,
        latest: null,
      });
    }
    return NextResponse.json({
      available: true,
      due: read.status.due,
      fieldId: read.status.fieldId,
      examSlug: read.status.examSlug,
      boardLabel: read.status.boardLabel,
      examDate: read.status.examDate,
      latest: read.status.latest,
    });
  } catch (error) {
    if (isExamOutcomeSchemaGap(error)) return unavailable();
    console.error("[exam-outcome] read", error);
    return NextResponse.json({ error: "Could not load that." }, { status: 500 });
  }
}

/** Create or update the signed-in student's own outcome. */
export async function POST(req: Request) {
  const { requireAuthenticatedApi } = await import("@/lib/api-access");
  const authResult = await requireAuthenticatedApi();
  if (!authResult.ok) return authResult.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  try {
    const saved = await submitExamOutcome({ userId: authResult.userId, body });
    revalidatePath("/dashboard");
    revalidatePath("/settings");
    return NextResponse.json({
      ok: true,
      outcome: saved.outcome,
      examDate: saved.examDate,
      newExamDate: saved.newExamDate,
    });
  } catch (error) {
    if (error instanceof ExamOutcomeRequestError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (isExamOutcomeSchemaGap(error)) {
      return NextResponse.json({ error: "Could not save that." }, { status: 503 });
    }
    console.error("[exam-outcome] save", error);
    return NextResponse.json({ error: "Could not save that." }, { status: 500 });
  }
}

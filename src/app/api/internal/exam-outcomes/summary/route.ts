import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/admin/auth";
import { loadExamOutcomeAggregate } from "@/lib/learning/exam-outcome/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Pass, fail, rescheduled, and skipped counts by board. No student identifiers. */
export async function GET() {
  const auth = await requireAdminPermission("analytics.view_full");
  if (auth instanceof NextResponse) return auth;

  try {
    const boards = await loadExamOutcomeAggregate();
    if (!boards) {
      return NextResponse.json(
        { error: "Outcome counts are unavailable right now." },
        { status: 503 }
      );
    }
    return NextResponse.json({ boards });
  } catch (error) {
    console.error("[exam-outcomes] summary", error);
    return NextResponse.json(
      { error: "Outcome counts are unavailable right now." },
      { status: 500 }
    );
  }
}

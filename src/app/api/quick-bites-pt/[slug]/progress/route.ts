import { NextResponse } from "next/server";
import { requireAuthenticatedApi } from "@/lib/api-access";
import { canPlayPtQuickBiteEpisode } from "@/lib/quick-bites/access";
import { getPtQuickBiteBySlug } from "@/lib/quick-bites/pt-catalog";
import { quickBiteProgressBodySchema } from "@/lib/quick-bites/progress-body";
import { upsertQuickBiteProgress } from "@/lib/quick-bites/progress-server";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ slug: string }> }
) {
  const { slug } = await ctx.params;
  const episode = getPtQuickBiteBySlug(slug);
  if (!episode) {
    return NextResponse.json({ error: "Episode not found" }, { status: 404 });
  }

  const authResult = await requireAuthenticatedApi(request);
  if (!authResult.ok) return authResult.response;

  if (!canPlayPtQuickBiteEpisode(authResult.access, slug)) {
    return NextResponse.json({ error: "Quick Bites require a paid membership." }, { status: 403 });
  }

  const body = quickBiteProgressBodySchema.parse(await request.json());
  const progress = await upsertQuickBiteProgress(authResult.userId, slug, body);
  return NextResponse.json({ ok: true, progress });
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSessionGuard } from "@/lib/session-guard";
import { normalizeEmail } from "@/lib/validators/auth";
import { joinPersonName, normalizeStoredName } from "@/lib/display-name";

export const runtime = "nodejs";

/** Returns the logged-in user's account record (no password hash). */
export async function GET(req: Request) {
  const guard = await requireSessionGuard(req);
  if (!guard.ok) return guard.response;

  const email = guard.session.user.email;
  if (!email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Prefer session userId — avoids a second email lookup when the cookie is fresh.
  const byId = await prisma.user.findUnique({
    where: { id: guard.userId },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      lastLoginAt: true,
    },
  });

  if (byId) {
    return NextResponse.json({
      user: {
        ...byId,
        name: normalizeStoredName(byId.name) ?? byId.name,
      },
    });
  }

  const normalized = normalizeEmail(email);
  const byEmail = await prisma.user.findUnique({
    where: { email: normalized },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      lastLoginAt: true,
    },
  });
  if (!byEmail) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({
    user: {
      ...byEmail,
      name: normalizeStoredName(byEmail.name) ?? byEmail.name,
    },
  });
}

const nameUpdateSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(60),
  lastName: z.string().trim().min(1, "Enter your last name.").max(60),
});

/** Saves the name collected after the first practice session. */
export async function PATCH(req: Request) {
  const guard = await requireSessionGuard(req);
  if (!guard.ok) return guard.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Enter your first and last name." }, { status: 400 });
  }

  const parsed = nameUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter your first and last name." }, { status: 400 });
  }

  const name =
    normalizeStoredName(joinPersonName(parsed.data.firstName, parsed.data.lastName)) ??
    joinPersonName(parsed.data.firstName, parsed.data.lastName);

  await prisma.user.update({
    where: { id: guard.userId },
    data: { name },
  });

  return NextResponse.json({ name });
}

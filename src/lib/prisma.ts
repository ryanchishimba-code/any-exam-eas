import type { PrismaClient } from "@prisma/client";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { assertRuntimeDatabaseUrl, ensureDatabaseUrlEnv } from "@/lib/database-url";
import { createResilientPrismaClient } from "@/lib/prisma-resilient-client";

const isNextBuild = process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD;

if (!isNextBuild) {
  ensureDatabaseUrlEnv();
}

/** Bump when Prisma schema adds/changes models so dev HMR replaces stale clients. */
const PRISMA_SCHEMA_VERSION = 15;

type GlobalPrisma = typeof globalThis & {
  prisma?: PrismaClient;
  prismaSchemaVersion?: number;
};

const globalForPrisma = globalThis as GlobalPrisma;

function createPrismaClient(): PrismaClient {
  return createResilientPrismaClient();
}

export { createResilientPrismaClient } from "@/lib/prisma-resilient-client";

function isPrismaClientCurrent(client: PrismaClient | undefined): client is PrismaClient {
  return Boolean(
    client &&
      typeof client.drugReviewCycle?.findUnique === "function" &&
      typeof client.drugCardProgress?.findUnique === "function" &&
      typeof client.memoryCardMastery?.findUnique === "function" &&
      typeof client.userSocialPost?.findUnique === "function" &&
      typeof client.scheduledSocialPost?.findUnique === "function" &&
      typeof client.readinessCheck?.findUnique === "function" &&
      typeof client.ngnImportBatch?.findUnique === "function" &&
      typeof client.blogPostRevision?.findUnique === "function" &&
      typeof client.examPassCheckIn?.findUnique === "function" &&
      typeof client.examOutcomeReport?.findUnique === "function" &&
      typeof client.panceFeedProgress?.findUnique === "function" &&
      typeof client.examFeedProgress?.findUnique === "function" &&
      typeof client.trialUpgradeOffer?.findUnique === "function"
  );
}

export function getPrisma(): PrismaClient {
  ensureDatabaseUrlEnv();
  if (process.env.VERCEL && !isNextBuild) {
    try {
      assertRuntimeDatabaseUrl();
    } catch (error) {
      const message = error instanceof Error ? error.message : "DATABASE_URL misconfigured";
      throw new Error(`[db] ${message}`);
    }
  }
  const cached = globalForPrisma.prisma;
  const versionMatch = globalForPrisma.prismaSchemaVersion === PRISMA_SCHEMA_VERSION;

  if (cached && versionMatch && isPrismaClientCurrent(cached)) {
    return cached;
  }

  const previous = globalForPrisma.prisma;
  const client = createPrismaClient();
  globalForPrisma.prisma = client;
  globalForPrisma.prismaSchemaVersion = PRISMA_SCHEMA_VERSION;

  if (previous && previous !== client) {
    void previous.$disconnect().catch(() => undefined);
  }

  return client;
}

/**
 * Prefer this on Vercel study paths: wakes Neon over HTTP (cached) then returns Prisma.
 * Safe to call on every request — warm is cached ~45s per isolate.
 */
export async function getReadyPrisma(): Promise<PrismaClient> {
  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    const { ensureNeonReady } = await import("@/lib/neon-warmup");
    await ensureNeonReady("prisma");
  }
  return getPrisma();
}

/** Lazy proxy so importing `@/lib/prisma` does not open a DB connection at module load. */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, _receiver) {
    const client = getPrisma();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

const dbUrl = ensureDatabaseUrlEnv();
if (process.env.NODE_ENV === "development" && dbUrl.startsWith("file:")) {
  void (async () => {
    try {
      const client = getPrisma();
      await client.$queryRawUnsafe("PRAGMA journal_mode=WAL");
      await client.$queryRawUnsafe("PRAGMA busy_timeout=30000");
      await client.$queryRawUnsafe("PRAGMA synchronous=NORMAL");
    } catch {
      /* ignore */
    }
  })();
}

/**
 * Short-lived snapshot of the served bank for one field.
 *
 * Counts come from ActiveInventoryCount. The sync cron already applied
 * active, qaPassed, and student eligibility. Grouping QuestionBankItem by
 * difficulty on this path re-parsed option JSON every minute and timed out
 * the dashboard. Difficulty is left unrated; domain totals still move when
 * the cron refreshes. The cache shares the inventory tag, so a purge drops it.
 */

import { unstable_cache } from "next/cache";
import { getExamBlueprint } from "@/lib/engine/blueprints";
import { blueprintCategoryIdForQuestion } from "@/lib/inventory/blueprint-domain-pool";
import { ACTIVE_INVENTORY_CACHE_TAG } from "@/lib/inventory/active-inventory-cache";
import { sqlQuery } from "@/lib/db";
import {
  buildServedBankStatsFromCounts,
  type ServedBankCountRow,
  type ServedBankStats,
} from "@/lib/learning/served-bank-stats";

/** Long enough to skip a repeat dashboard read, short enough that a hide or add shows up quickly. */
export const PRACTICE_BANK_STATS_REVALIDATE_SECONDS = 60;

export const PRACTICE_BANK_STATS_CACHE_KEY = "practice-bank-stats-v1";

type BankGroupRow = {
  subjectId: string | null;
  clientNeeds: string | null;
  blueprintDomain: string | null;
  difficulty: number | string | null;
  count: number | string;
};

function domainIdForGroup(fieldId: string, row: BankGroupRow): string | null {
  const explicit = row.blueprintDomain?.trim();
  if (explicit) {
    const fromDomain = blueprintCategoryIdForQuestion(fieldId, {
      subjectId: explicit,
      clientNeeds: explicit,
    });
    if (fromDomain) return fromDomain;
  }
  return blueprintCategoryIdForQuestion(fieldId, {
    subjectId: row.subjectId,
    clientNeeds: row.clientNeeds,
  });
}

export async function loadPracticeBankStats(fieldId: string): Promise<ServedBankStats | null> {
  const blueprint = getExamBlueprint(fieldId);
  if (!blueprint) return null;
  const rows = (await sqlQuery(
    `
    SELECT
      COALESCE("subjectId", '') AS "subjectId",
      COALESCE(NULLIF(BTRIM("clientNeeds"), ''), '') AS "clientNeeds",
      '' AS "blueprintDomain",
      NULL::int AS difficulty,
      SUM("count")::int AS count
    FROM "ActiveInventoryCount"
    WHERE "fieldId" = $1
    GROUP BY 1, 2
    `,
    [fieldId],
    { timeoutMs: 5_000 }
  )) as BankGroupRow[];

  const grouped: ServedBankCountRow[] = rows.map((row) => {
    const difficulty =
      row.difficulty == null || row.difficulty === "" ? null : Number(row.difficulty);
    return {
      domainId: domainIdForGroup(fieldId, row),
      difficulty: Number.isFinite(difficulty) ? difficulty : null,
      count: Math.max(0, Math.floor(Number(row.count)) || 0),
    };
  });

  return buildServedBankStatsFromCounts({
    categories: blueprint.categories.map((category) => ({
      id: category.id,
      label: category.label,
      blueprintWeightPct: Math.round(category.weight * 1000) / 10,
    })),
    rows: grouped,
  });
}

const practiceBankInflight = new Map<string, Promise<ServedBankStats | null>>();

export async function getCachedPracticeBankStats(fieldId: string): Promise<ServedBankStats | null> {
  const id = fieldId.trim();
  if (!id || !getExamBlueprint(id)) return null;
  const existing = practiceBankInflight.get(id);
  if (existing) return existing;
  const pending = (async () => {
    try {
      return await unstable_cache(
        () => loadPracticeBankStats(id),
        [PRACTICE_BANK_STATS_CACHE_KEY, id],
        {
          revalidate: PRACTICE_BANK_STATS_REVALIDATE_SECONDS,
          tags: [ACTIVE_INVENTORY_CACHE_TAG],
        }
      )();
    } catch (error) {
      console.warn(
        "[practice-bank] served snapshot unavailable:",
        error instanceof Error ? error.message : error
      );
      return null;
    }
  })().finally(() => {
    practiceBankInflight.delete(id);
  });
  practiceBankInflight.set(id, pending);
  return pending;
}

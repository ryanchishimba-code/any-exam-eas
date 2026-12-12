/**
 * Families a student has already answered, for practice and custom quizzes.
 *
 * Two indexed reads: the student's attempts on this board, then the family
 * string on those question rows. No per-question round trip and no scan of
 * unrelated boards. Nursing also treats an untagged answered id as its own
 * family. Other boards exclude only explicit `curation_meta.family` labels,
 * so a board with no family tags is not filtered.
 */
import type { Prisma } from "@prisma/client";
import { sqlQuery } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import {
  QUESTION_FAMILY_META_KEY,
  readStoredQuestionFamily,
} from "@/lib/exam-prep/nclex/question-family";

/** Recent distinct answered ids. Older than this stay out of one request. */
const ANSWERED_ID_CAP = 8000;
const FAMILY_LOOKUP_CHUNK = 2000;

export type SeenNclexFamilies = {
  /** Answered bank ids. Used to leave those rows out of the unseen pull. */
  answeredIds: string[];
  /** Non-empty `curation_meta.family` values among those rows. */
  familyLabels: string[];
  /**
   * Selection keys: explicit family labels, plus the id of any answered
   * question whose stored family is null (that row is its own family).
   */
  keys: ReadonlySet<string>;
};

export function emptySeenNclexFamilies(): SeenNclexFamilies {
  return { answeredIds: [], familyLabels: [], keys: new Set() };
}

export function hasSeenNclexFamilies(seen: SeenNclexFamilies | null | undefined): seen is SeenNclexFamilies {
  if (!seen) return false;
  return seen.answeredIds.length > 0 || seen.familyLabels.length > 0;
}

export function seenNclexFamilyKeySet(seen: SeenNclexFamilies | null | undefined): Set<string> {
  if (!seen) return new Set();
  return new Set(seen.keys);
}

/**
 * Prisma filter for rows whose family is still unseen.
 * Explicit labels exclude every sibling. Answered ids exclude that row,
 * which is also the whole family when `family` is null.
 */
export function unseenNclexFamilyWhere(seen: SeenNclexFamilies): Prisma.QuestionBankItemWhereInput {
  const parts: Prisma.QuestionBankItemWhereInput[] = [];
  if (seen.answeredIds.length > 0) {
    parts.push({ id: { notIn: seen.answeredIds } });
  }
  if (seen.familyLabels.length > 0) {
    parts.push({
      NOT: {
        OR: seen.familyLabels.map((family) => ({
          curationMeta: { path: [QUESTION_FAMILY_META_KEY], equals: family },
        })),
      },
    });
  }
  return parts.length > 0 ? { AND: parts } : {};
}

/**
 * Exclude sibling rows of families this student has already answered.
 * Does not exclude answered ids. A board with no stored family labels
 * gets a null filter and keeps its current sample.
 */
export function unseenStoredFamilyLabelWhere(
  seen: SeenNclexFamilies | null | undefined
): Prisma.QuestionBankItemWhereInput | null {
  if (!seen || seen.familyLabels.length === 0) return null;
  return {
    NOT: {
      OR: seen.familyLabels.map((family) => ({
        curationMeta: { path: [QUESTION_FAMILY_META_KEY], equals: family },
      })),
    },
  };
}

type AttemptIdRow = { id: string };

export async function loadSeenNclexFamilies(userId: string, fieldId: string): Promise<SeenNclexFamilies> {
  const idRows = (await sqlQuery(
    `
    SELECT id
    FROM (
      SELECT DISTINCT ON (key) key AS id, "createdAt"
      FROM (
        SELECT COALESCE(NULLIF(btrim("bankItemId"), ''), NULLIF(btrim("questionKey"), '')) AS key,
               "createdAt"
        FROM "QuestionAttempt"
        WHERE "userId" = $1 AND "fieldId" = $2
      ) raw
      WHERE key IS NOT NULL AND key <> ''
      ORDER BY key, "createdAt" DESC
    ) deduped
    ORDER BY "createdAt" DESC
    LIMIT $3
    `,
    [userId, fieldId, ANSWERED_ID_CAP]
  )) as AttemptIdRow[];

  const answeredIds: string[] = [];
  const seenId = new Set<string>();
  for (const row of idRows) {
    const id = row.id?.trim();
    if (!id || seenId.has(id)) continue;
    seenId.add(id);
    answeredIds.push(id);
  }
  if (answeredIds.length === 0) return emptySeenNclexFamilies();

  const familyLabels: string[] = [];
  const labelSeen = new Set<string>();
  const keys = new Set<string>();
  const found = new Set<string>();

  for (let offset = 0; offset < answeredIds.length; offset += FAMILY_LOOKUP_CHUNK) {
    const chunk = answeredIds.slice(offset, offset + FAMILY_LOOKUP_CHUNK);
    const rows = await prisma.questionBankItem.findMany({
      where: { id: { in: chunk } },
      select: { id: true, curationMeta: true },
    });
    for (const row of rows) {
      found.add(row.id);
      const stored = readStoredQuestionFamily(row.curationMeta);
      if (stored) {
        keys.add(stored);
        if (!labelSeen.has(stored)) {
          labelSeen.add(stored);
          familyLabels.push(stored);
        }
        continue;
      }
      keys.add(row.id);
    }
  }

  for (const id of answeredIds) {
    if (!found.has(id)) keys.add(id);
  }

  return { answeredIds, familyLabels, keys };
}

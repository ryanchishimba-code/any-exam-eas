/**
 * Cheap serve-time guard: one practice set or exam sitting does not repeat
 * a near-duplicate stem or a shared template cluster.
 * Compares only against rows already chosen. Sequential case steps stay.
 */
import { sequentialSetId } from "@/lib/exam-prep/sequential-case";
import { templateFamilyId } from "@/lib/exam-prep/sitting-clusters";
import type { BankItem } from "@/lib/question-bank";

const STEM_NEAR = 0.84;
const MIN_TOKENS = 8;

const TOKEN_STOP = new Set([
  "which",
  "what",
  "when",
  "that",
  "this",
  "with",
  "from",
  "have",
  "been",
  "your",
  "their",
  "about",
  "should",
  "would",
  "could",
  "nurse",
  "client",
  "patient",
  "following",
  "most",
  "first",
  "best",
  "select",
]);

/** Ages and room numbers drop out. Other digits stay, so an id is still distinct. */
export function normalizeStemForSimilarity(stem: string): string {
  return stem
    .toLowerCase()
    .replace(/\b\d{1,3}[- ]year[- ]old\b/g, "age")
    .replace(/\broom\s+#?\d+\b/g, "room")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stemTokens(normalized: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const token of normalized.split(" ")) {
    if (token.length <= 3 || TOKEN_STOP.has(token) || seen.has(token)) continue;
    seen.add(token);
    out.push(token);
  }
  return out;
}

function jaccard(left: readonly string[], right: readonly string[]): number {
  if (left.length === 0 && right.length === 0) return 1;
  const rightSet = new Set(right);
  let shared = 0;
  for (const token of left) {
    if (rightSet.has(token)) shared += 1;
  }
  const union = new Set([...left, ...right]).size;
  return union > 0 ? shared / union : 0;
}

export function stemsAreNearDuplicates(left: string, right: string): boolean {
  const a = normalizeStemForSimilarity(left);
  const b = normalizeStemForSimilarity(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const leftTokens = stemTokens(a);
  const rightTokens = stemTokens(b);
  if (leftTokens.length < MIN_TOKENS || rightTokens.length < MIN_TOKENS) return false;
  return jaccard(leftTokens, rightTokens) >= STEM_NEAR;
}

/** Stored cluster, or a generator family id. A case set id is not a cluster. */
export function serveTemplateClusterKey(item: BankItem): string | null {
  if (sequentialSetId(item)) return null;
  const cluster = item.clusterId?.trim();
  if (cluster) return `cluster:${cluster}`;
  const family = templateFamilyId(item);
  if (!family || family.startsWith("seq:")) return null;
  return family;
}

type KeptStem = { tokens: string[]; normalized: string; cluster: string | null };

function signature(item: BankItem): KeptStem {
  const normalized = normalizeStemForSimilarity(item.question ?? "");
  return {
    normalized,
    tokens: stemTokens(normalized),
    cluster: serveTemplateClusterKey(item),
  };
}

function conflicts(item: BankItem, kept: readonly KeptStem[]): boolean {
  if (sequentialSetId(item)) return false;
  const next = signature(item);
  for (const prior of kept) {
    if (next.cluster && prior.cluster && next.cluster === prior.cluster) return true;
    if (!next.normalized || !prior.normalized) continue;
    if (next.normalized === prior.normalized) return true;
    if (
      next.tokens.length >= MIN_TOKENS &&
      prior.tokens.length >= MIN_TOKENS &&
      jaccard(next.tokens, prior.tokens) >= STEM_NEAR
    ) {
      return true;
    }
  }
  return false;
}

/**
 * True when this standalone row repeats a stem or template cluster already
 * chosen. Steps of one case are never near-duplicates of each other.
 */
export function conflictsWithServedStems(item: BankItem, selected: readonly BankItem[]): boolean {
  const setId = sequentialSetId(item);
  const standalones = selected.filter((row) => {
    const rowSet = sequentialSetId(row);
    if (setId && rowSet === setId) return false;
    return rowSet == null;
  });
  return conflicts(item, standalones.map(signature));
}

/** Postgres text, varchar, and jsonb reject U+0000 (error 22021). */
export function stripNul(value: string): string {
  if (!value.includes("\u0000")) return value;
  return value.replaceAll("\u0000", "");
}

/** Strip U+0000 from each string. Empty results are dropped. */
export function stripNulList(values: readonly string[]): string[] {
  const out: string[] = [];
  for (const value of values) {
    const cleaned = stripNul(value).trim();
    if (cleaned) out.push(cleaned);
  }
  return out;
}

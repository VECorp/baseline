/** An ILIKE pattern matching `term` anywhere, with LIKE wildcards in the term escaped. */
export function containsPattern(term: string) {
  return `%${term.replace(/[%_\\]/g, "\\$&")}%`
}

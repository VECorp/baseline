/**
 * URL-safe slug: "Ping Pong Doubles!" -> "ping-pong-doubles". Apostrophes join
 * a word rather than split it: "Summoner's Rift" -> "summoners-rift".
 */
export function slugify(value: string, maxLength = 60) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "")
}

/** Short random suffix for making slugs unique, e.g. "k3x9". */
export function randomSuffix(length = 4) {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")
}

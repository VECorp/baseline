/**
 * node-postgres treats sslmode=require (what Neon's URLs say), prefer and
 * verify-ca as verify-full today, and warns on every new connection that pg v9
 * will give them libpq's weaker meaning. Asking for verify-full keeps today's
 * behavior and quiets the warning.
 */
export function withVerifiedSsl(url: string) {
  return url.replace(/([?&]sslmode=)(?:require|prefer|verify-ca)(?=&|$)/, "$1verify-full")
}

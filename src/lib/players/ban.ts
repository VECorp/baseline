// Bans: how long one lasts, and whether one is in force.

/** How long a ban lasts, in days (null: until a super admin lifts it). */
export const BAN_LENGTHS = { "1d": 1, "7d": 7, "30d": 30, permanent: null } as const
export type BanLength = keyof typeof BAN_LENGTHS

export const BAN_LENGTH_LABEL: Record<BanLength, string> = {
  "1d": "1 day",
  "7d": "7 days",
  "30d": "30 days",
  permanent: "Until I lift it",
}

/** A ban is in force until it runs out (a timed ban lifts itself). */
export const isBanned = (account: { banned: boolean | null; banExpires: Date | null }, now = new Date()) =>
  Boolean(account.banned) && (account.banExpires === null || account.banExpires > now)

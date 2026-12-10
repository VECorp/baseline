// Demo community for local development: players with generated (non-real)
// avatars, profiles and tennis details. Run with `pnpm db:seed --demo`.
// Never in production.
import { hashPassword } from "better-auth/crypto"
import { and, asc, eq, isNull, like } from "drizzle-orm"

import { db } from "@/lib/db"
import { account, playerProfiles, playerGames, skillLevels, games, user } from "@/lib/db/schema"
import { BACKHANDS, GAME } from "@/lib/game/tennis"
import { CARD_THEMES } from "@/lib/players/profile-input"
import { putPublicFile } from "@/lib/storage"
import { demoAvatarWebp, hashSeed } from "./lib/demo-avatar"

export const DEMO_PASSWORD = "demo-password"
/** A ready-made super admin for local development only (never created against a hosted database). */
export const LOCAL_ADMIN = { name: "Alex Admin", email: "admin@baseline.local", password: "admin-password-1" }
export const DEMO_DOMAIN = "demo.baseline.local"
/** Percent of the demo community at each NTRP rating, 2.5 to 5.0+: mostly 3.0 to 4.0. */
const TIER_ODDS = [10, 26, 28, 20, 12, 4]
/** Nobody here started before 1980. */
const RELEASE_YEAR = 1980
/** The last few demo players are still waiting for approval, so the admin queue has something in it. */
const PENDING_DEMO_PLAYERS = 3

const FIRST = [
  "Jordan",
  "Maya",
  "Marcus",
  "Aaliyah",
  "Diego",
  "Priya",
  "Tyrell",
  "Sofia",
  "Kenji",
  "Imani",
  "Luis",
  "Grace",
  "Andre",
  "Nina",
  "Darius",
  "Elena",
  "Malik",
  "Hannah",
  "Omar",
  "Chloe",
  "Xavier",
  "Leila",
  "Trevor",
  "Zoe",
  "Isaiah",
  "Mei",
  "Caleb",
  "Rosa",
  "Jamal",
  "Ava",
  "Mateo",
  "Keisha",
  "Ethan",
  "Yara",
  "Devin",
  "Lucia",
  "Kofi",
  "Sara",
  "Nate",
  "Tasha",
]
const LAST = [
  "Rivera",
  "Chen",
  "Johnson",
  "Patel",
  "Okafor",
  "Nguyen",
  "Williams",
  "Garcia",
  "Kim",
  "Brooks",
  "Hernandez",
  "Walker",
  "Silva",
  "Thompson",
  "Ali",
  "Moreno",
  "Washington",
  "Park",
  "Bennett",
  "Diaz",
  "Coleman",
  "Rossi",
  "Murphy",
  "Adeyemi",
  "Lopez",
  "Foster",
  "Tanaka",
  "Reyes",
  "Hayes",
  "Novak",
  "Ortiz",
  "Grant",
  "Mensah",
  "Cruz",
  "Shaw",
  "Ibrahim",
  "Ward",
  "Santos",
  "Fischer",
  "Lee",
]
const HOMETOWNS = [
  "East Side",
  "Riverside",
  "Downtown",
  "Westgate",
  "North Park",
  "Harbor View",
  "Oak Hill",
  "Southside",
  "Midtown",
  "Lakeshore",
]
const NICKNAMES = [
  "Baron Thief",
  "Flash Fwd",
  "Smite Lord",
  "Ward Bot",
  "Lefty",
  "The Professor",
  "Pentakill",
  "Mid or Feed",
  "Ironhands",
  "Showtime",
  "Glass Cannon",
  "Hook City",
]
const BIOS = [
  "One more game, then bed. Probably.",
  "Will flame nobody, will ping everything.",
  "Started in Bronze, climbing ever since.",
  "Here for the competition, staying for the post-game lobby.",
  "Wards first. Always.",
  "Former collegiate sub chasing one more title.",
]

/** Small deterministic PRNG so the demo community is the same every time. */
function rng(seed: number) {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

/** True when the database runs on this machine (so a known admin password can't leak to a hosted one). */
function isLocalDatabase() {
  const host = new URL(process.env.DATABASE_URL ?? "postgres://unknown").hostname
  return host === "localhost" || host === "127.0.0.1" || host === "::1"
}

async function seedLocalAdmin() {
  if (!isLocalDatabase()) return
  const [existing] = await db
    .select({ id: user.id, role: user.role })
    .from(user)
    .where(eq(user.email, LOCAL_ADMIN.email))
    .limit(1)
  if (existing) {
    // From before super admins: the local admin is one, so admins can be tried out locally.
    if (existing.role === "admin") await db.update(user).set({ role: "superadmin" }).where(eq(user.id, existing.id))
    return
  }
  const id = "local_admin"
  await db.transaction(async (tx) => {
    await tx
      .insert(user)
      .values({ id, name: LOCAL_ADMIN.name, email: LOCAL_ADMIN.email, emailVerified: true, role: "superadmin" })
    await tx.insert(account).values({
      id: `${id}_cred`,
      accountId: id,
      providerId: "credential",
      userId: id,
      password: await hashPassword(LOCAL_ADMIN.password),
    })
  })
  console.log(`+ local admin ${LOCAL_ADMIN.email} (password: ${LOCAL_ADMIN.password})`)
}

export async function seedDemo() {
  if (process.env.VERCEL_ENV === "production") throw new Error("Refusing to seed demo data in production")
  await seedLocalAdmin()

  const passwordHash = await hashPassword(DEMO_PASSWORD)
  const thisYear = new Date().getFullYear()
  let created = 0

  for (let i = 0; i < FIRST.length; i++) {
    const fullName = `${FIRST[i]} ${LAST[i]}`
    const email = `${FIRST[i].toLowerCase()}.${LAST[i].toLowerCase()}@${DEMO_DOMAIN}`
    const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1)
    if (existing) continue

    const rand = rng(hashSeed(email))
    const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)]
    const userId = `demo_${hashSeed(email).toString(36)}${i}`
    const age = 16 + Math.floor(rand() * 20)
    const birthDate = `${thisYear - age}-${String(1 + Math.floor(rand() * 12)).padStart(2, "0")}-${String(1 + Math.floor(rand() * 28)).padStart(2, "0")}`

    await db.transaction(async (tx) => {
      await tx.insert(user).values({ id: userId, name: fullName, email, emailVerified: true })
      await tx
        .insert(account)
        .values({ id: `${userId}_cred`, accountId: userId, providerId: "credential", userId, password: passwordHash })
      const photo = await putPublicFile(
        `players/${userId}/photo.webp`,
        await demoAvatarWebp(email, 1 + Math.floor(rand() * 98)),
        "image/webp"
      )
      await tx.insert(playerProfiles).values({
        userId,
        handle: `${FIRST[i]}-${LAST[i]}`.toLowerCase(),
        fullName,
        birthDate,
        photoUrl: photo.url,
        photoKey: photo.key,
        hometown: pick(HOMETOWNS),
        nickname: rand() < 0.55 ? pick(NICKNAMES) : null,
        bio: rand() < 0.7 ? pick(BIOS) : null,
        cardTheme: pick(CARD_THEMES),
        completedAt: new Date(),
        approvedAt: i >= FIRST.length - PENDING_DEMO_PLAYERS ? null : new Date(),
      })
    })
    created++
  }
  console.log(`+ ${created} demo players (password: ${DEMO_PASSWORD})`)
  await seedDemoGameDetails()
}

/**
 * Every demo player has their tennis details: an NTRP rating, the hand they
 * play with, a backhand and the year they started. Runs for players who already exist
 * too, so one missing them (e.g. after an older database was migrated) catches up.
 */
async function seedDemoGameDetails() {
  const [game] = await db
    .select({ id: games.id, positions: games.positions })
    .from(games)
    .where(eq(games.slug, GAME.slug))
    .limit(1)
  if (!game) throw new Error("Tennis is missing: ensureBaseline() runs before the demo")
  const tiers = await db
    .select({ id: skillLevels.id })
    .from(skillLevels)
    .where(eq(skillLevels.gameId, game.id))
    .orderBy(asc(skillLevels.rank))
  const players = await db
    .select({
      userId: user.id,
      email: user.email,
      fullName: playerProfiles.fullName,
      birthDate: playerProfiles.birthDate,
    })
    .from(user)
    .innerJoin(playerProfiles, eq(playerProfiles.userId, user.id))
    .leftJoin(playerGames, eq(playerGames.userId, user.id))
    .where(and(like(user.email, `%@${DEMO_DOMAIN}`), isNull(playerGames.userId)))
    .orderBy(asc(user.email))
  const thisYear = new Date().getFullYear()
  let added = 0
  for (const player of players) {
    const rand = rng(hashSeed(`${player.email}:${GAME.slug}`))
    const age = thisYear - Number(player.birthDate.slice(0, 4))
    // Nobody here started before they were 6.
    const years = Math.min(thisYear - RELEASE_YEAR, Math.max(0, age - 6), Math.floor(rand() * 12))
    let roll = rand() * 100
    let tier = TIER_ODDS.findIndex((odds) => (roll -= odds) < 0)
    if (tier < 0) tier = TIER_ODDS.length - 1
    // Veterans climbed a little higher.
    if (years >= 8 && rand() < 0.5) tier++
    tier = Math.min(tier, tiers.length - 1)
    await db.insert(playerGames).values({
      userId: player.userId,
      gameId: game.id,
      debutYear: thisYear - years,
      skillLevelId: tiers[tier].id,
      position: game.positions.length ? game.positions[Math.floor(rand() * game.positions.length)] : null,
      backhand: BACKHANDS[Math.floor(rand() * BACKHANDS.length)],
    })
    added++
  }
  if (added) console.log(`+ tennis details for ${added} demo players`)

}

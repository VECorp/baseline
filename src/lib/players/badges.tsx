import type { IconType } from "react-icons"
import {
  LuBanknote,
  LuCrown,
  LuFlag,
  LuFlame,
  LuLayers,
  LuMedal,
  LuShield,
  LuSparkles,
  LuSwords,
  LuTrophy,
} from "react-icons/lu"

/** Achievements shown on player cards. Earned automatically from results. */
export const BADGES = {
  debut: { label: "Debut", description: "Played a first Baseline tournament", Icon: LuSparkles },
  "first-win": { label: "First Blood", description: "Won a first match", Icon: LuFlag },
  podium: { label: "Podium", description: "Finished in the top 3", Icon: LuMedal },
  champion: { label: "Champion", description: "Won a tournament", Icon: LuTrophy },
  dynasty: { label: "Dynasty", description: "Won 3 or more tournaments", Icon: LuCrown },
  "streak-5": { label: "Pentakill", description: "Won 5 matches in a row", Icon: LuFlame },
  flex: { label: "Flex Player", description: "Competed in 3 different formats", Icon: LuLayers },
  "in-the-money": { label: "In the Money", description: "Won prize money", Icon: LuBanknote },
  veteran: { label: "Veteran", description: "Played 10 tournaments", Icon: LuShield },
  "giant-slayer": { label: "Giant Slayer", description: "Beat a #1 seed", Icon: LuSwords },
} satisfies Record<string, { label: string; description: string; Icon: IconType }>

export type BadgeKey = keyof typeof BADGES

/** How many badges there are to earn. */
export const BADGE_COUNT = Object.keys(BADGES).length

/** Highest-signal badges first; cards show the first few. */
const BADGE_ORDER: BadgeKey[] = [
  "dynasty",
  "champion",
  "giant-slayer",
  "streak-5",
  "in-the-money",
  "podium",
  "flex",
  "veteran",
  "first-win",
  "debut",
]

/** What a player has done, as far as badges care. */
export type BadgeRecord = {
  tournaments: number
  /** Different formats played, e.g. 1v1 and 5v5. */
  formats: number
  wins: number
  /** Top-3 finishes. */
  podiums: number
  titles: number
  longestWinStreak: number
  winningsCents: number
  /** Matches won against a #1 seed. */
  topSeedWins: number
}

/** The badges a record earns, highest-signal first. Dynasty replaces Champion. */
export function earnedBadges(record: BadgeRecord): BadgeKey[] {
  const earned = new Set<BadgeKey>()
  if (record.tournaments >= 1) earned.add("debut")
  if (record.wins >= 1) earned.add("first-win")
  if (record.podiums >= 1) earned.add("podium")
  if (record.titles >= 3) earned.add("dynasty")
  else if (record.titles >= 1) earned.add("champion")
  if (record.longestWinStreak >= 5) earned.add("streak-5")
  if (record.formats >= 3) earned.add("flex")
  if (record.winningsCents > 0) earned.add("in-the-money")
  if (record.tournaments >= 10) earned.add("veteran")
  if (record.topSeedWins >= 1) earned.add("giant-slayer")
  return BADGE_ORDER.filter((key) => earned.has(key))
}

/** The longest run of wins in results oldest first (true = won). */
export function longestWinStreak(results: boolean[]) {
  let longest = 0
  let run = 0
  for (const won of results) {
    run = won ? run + 1 : 0
    longest = Math.max(longest, run)
  }
  return longest
}

export function BadgeIcon({ badgeKey, className }: { badgeKey: string; className?: string }) {
  const Icon = badgeKey in BADGES ? BADGES[badgeKey as BadgeKey].Icon : LuMedal
  return <Icon className={className} aria-hidden />
}

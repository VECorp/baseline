// League of Legends, the one game Baseline runs. This is how it starts out; admins
// tune formats, modes, ranks and roles under Admin > Game.
import type { GameInput } from "./game-input"

export const GAME = { slug: "league-of-legends", name: "League of Legends" } as const

// A format's key is how game modes refer to it before it's saved; the name is unique.
const format = (name: string, teamSize: number) => ({
  key: name,
  name,
  teamSize,
  allowSolo: true,
  allowTeams: teamSize > 1,
  active: true,
})
const mode = (name: string, description: string, formatKeys: string[]) => ({
  name,
  description,
  active: true,
  formatKeys,
})

export const LEAGUE_OF_LEGENDS: GameInput = {
  minAge: 13,
  formats: [format("1v1", 1), format("2v2", 2), format("3v3", 3), format("5v5", 5)],
  modes: [
    mode("ARAM", "All random champions, all mid on Howling Abyss", ["1v1", "2v2", "3v3", "5v5"]),
    // The full game. Lanes and jungle only work with five a side.
    mode("Summoner's Rift", "The full game: three lanes and the jungle", ["5v5"]),
  ],
  // Ranked tiers, which every player already knows their place in. The top tiers are rare.
  skillLevels: ["Iron", "Bronze", "Silver", "Gold", "Platinum", "Emerald", "Diamond", "Master+"].map((label) => ({
    label,
  })),
  matchmaking: { weights: { skill: 5, experience: 2 } },
  positions: ["Top", "Jungle", "Mid", "ADC", "Support", "Fill"],
}

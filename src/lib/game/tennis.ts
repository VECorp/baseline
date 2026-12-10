// Tennis, the one game Baseline runs. This is how it starts out; admins tune
// formats, court surfaces, ratings and hands under Admin > Game.
import type { GameInput } from "./game-input"

export const GAME = { slug: "tennis", name: "Tennis" } as const

/** Backhands a player picks from. Fixed: unlike ratings, there's nothing for admins to tune. */
export const BACKHANDS = ["One-handed", "Two-handed"] as const
export type Backhand = (typeof BACKHANDS)[number]

// A format's key is how court surfaces refer to it before it's saved; the name is unique.
const format = (name: string, teamSize: number) => ({
  key: name,
  name,
  teamSize,
  // Doubles: a player may sign up alone and get a partner, or a pair may sign up together.
  allowSolo: true,
  allowTeams: teamSize > 1,
  active: true,
})
const surface = (name: string, description: string, formatKeys: string[]) => ({
  name,
  description,
  active: true,
  formatKeys,
})

export const TENNIS: GameInput = {
  minAge: 13,
  formats: [format("Singles", 1), format("Doubles", 2)],
  // The court surface is the "mode" of a tournament.
  modes: [
    surface("Hard", "Medium pace, true bounce", ["Singles", "Doubles"]),
    surface("Clay", "Slow and high bouncing: long rallies", ["Singles", "Doubles"]),
    surface("Grass", "Fast and low: serve and volley", ["Singles", "Doubles"]),
  ],
  // NTRP self-ratings, which most club players already know. 5.0+ is rare.
  skillLevels: ["2.5", "3.0", "3.5", "4.0", "4.5", "5.0+"].map((label) => ({ label })),
  matchmaking: { weights: { skill: 5, experience: 2 } },
  positions: ["Right-handed", "Left-handed"],
}

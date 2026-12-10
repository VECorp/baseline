import type { MatchmakingConfig as EngineMatchmaking } from "@/engine"

import type { MatchmakingConfig } from "./config"

/** Maps the admin-facing matchmaking config onto the engine's. */
export function toEngineMatchmaking(config: MatchmakingConfig): EngineMatchmaking {
  return { weights: { skill: config.weights.skill, experience: config.weights.experience } }
}

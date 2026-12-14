/**
 * Baseline's bracket & matchmaking engine: pure, deterministic TypeScript.
 * See the module docs for the rules each part implements.
 */
export * from "./types"
export { hashString, mulberry32, seededShuffle, tieBreakKey } from "./random"
export {
  ATTR_KEYS,
  EXPERIENCE_CAP_YEARS,
  experienceScale,
  profileScore,
  scorePlayers,
  teamStrength,
  yearsOfExperience,
  type AttrKey,
  type MatchmakingConfig,
  type ProfileInput,
  type ProfileScore,
  type Strength,
} from "./strength"
export {
  DEFAULT_START,
  MIN_DEVIATION,
  PROVISIONAL_DEVIATION,
  RATING_MAX,
  RATING_MIN,
  START_DEVIATION,
  UNKNOWN_DEVIATION,
  countsForRating,
  isProvisional,
  reliability,
  replayRatings,
  startingRating,
  winProbability,
  type RatedMatch,
  type RatingState,
  type StartingRating,
} from "./rating"
export { bracketSizeFor, drawLabels, isPowerOfTwo, seedOrder, seedTier } from "./bracket/seeding"
export {
  computePlacements,
  getFormat,
  hasThirdPlaceMatch,
  roundLabel,
  type BracketFormat,
  type FormatOptions,
} from "./bracket/format"
export { generateBracket, rankEntries, type EntryInput, type GenerateOptions } from "./bracket/generate"
export { entriesWithResults, flipScore, hasAnyResult, isDecided, orderNodes, resolve } from "./bracket/resolve"
export { applyEdit, type BracketEdit, type EditOutcome } from "./bracket/edits"
export {
  cascadeInvalidations,
  correctResult,
  previewCorrection,
  recordResult,
  type InvalidatedResult,
  type ResultInput,
} from "./bracket/results"
export { validateScore } from "./scoring"
export {
  allocatePayouts,
  placeAmounts,
  playerPrizes,
  validatePayoutStructure,
  winnerPrize,
  type PayoutLine,
  type PayoutStructure,
  type PlayerPrizeLine,
  type PrizeRule,
} from "./payouts"
export {
  applyRosterEdit,
  formTeams,
  type FormedTeam,
  type PremadeTeam,
  type RosterEdit,
  type SoloPlayer,
  type TeamFormation,
  type TeamFormationInput,
  type TeamRoster,
} from "./teams"

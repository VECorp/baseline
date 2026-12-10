import "server-only"

import type { CardStats, PlayerCardData } from "@/lib/players/card"
import { ageOn } from "@/lib/players/profile-input"
import type { MyProfile } from "./profile"

export const EMPTY_STATS: CardStats = {
  wins: 0,
  losses: 0,
  tournaments: 0,
  titles: 0,
  winningsCents: 0,
  form: [],
  streak: null,
}

/** Builds card data from a profile plus (optional) competition history. */
export function buildCardData(
  profile: Pick<
    MyProfile,
    | "handle"
    | "fullName"
    | "nickname"
    | "photoUrl"
    | "cardTheme"
    | "bio"
    | "birthDate"
    | "hometown"
    | "game"
    | "approvedAt"
  >,
  asOf: Date,
  extras: Partial<Pick<PlayerCardData, "stats" | "badges" | "platformDebut">> = {}
): PlayerCardData {
  const { game } = profile
  return {
    handle: profile.handle,
    fullName: profile.fullName,
    nickname: profile.nickname,
    photoUrl: profile.photoUrl,
    theme: profile.cardTheme,
    bio: profile.bio,
    age: ageOn(profile.birthDate, asOf),
    hometown: profile.hometown,
    game: game
      ? { rank: game.skillLabel, role: game.position, backhand: game.backhand, debutYear: game.debutYear }
      : null,
    approved: profile.approvedAt !== null,
    platformDebut: extras.platformDebut ?? null,
    stats: extras.stats ?? EMPTY_STATS,
    badges: extras.badges ?? [],
  }
}

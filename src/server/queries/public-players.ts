import "server-only"

import { and, isNotNull, sql } from "drizzle-orm"

import { playerProfiles, user } from "@/lib/db/schema"

/**
 * A player anyone can see: they finished their profile and aren't banned. Banned players drop
 * out of the directory, search, rankings and leaderboards, and their profile page is gone,
 * until they're unbanned. Their past matches stay in the brackets they played.
 */
export const isPublicPlayer = () =>
  and(
    isNotNull(playerProfiles.completedAt),
    // A timed ban that has run out no longer counts.
    sql`not exists (select 1 from ${user} where ${user.id} = ${playerProfiles.userId} and ${user.banned}
      and (${user.banExpires} is null or ${user.banExpires} > now()))`
  )

/** Re-renders demo players' generated avatars in place (development only). */
import "./load-env"

import { eq, like } from "drizzle-orm"

import { db, pool } from "@/lib/db"
import { playerProfiles, user } from "@/lib/db/schema"
import { deletePublicFile, putPublicFile } from "@/lib/storage"
import { demoAvatarWebp } from "./lib/demo-avatar"

async function main() {
  const rows = await db
    .select({ userId: user.id, email: user.email, photoKey: playerProfiles.photoKey })
    .from(user)
    .innerJoin(playerProfiles, eq(playerProfiles.userId, user.id))
    .where(like(user.email, "%@demo.baseline.local"))
  for (const [index, row] of rows.entries()) {
    const photo = await putPublicFile(
      `players/${row.userId}/photo.webp`,
      await demoAvatarWebp(row.email, 1 + ((index * 7) % 98)),
      "image/webp"
    )
    await db
      .update(playerProfiles)
      .set({ photoUrl: photo.url, photoKey: photo.key })
      .where(eq(playerProfiles.userId, row.userId))
    await deletePublicFile(row.photoKey)
  }
  console.log(`Re-rendered ${rows.length} demo avatars`)
}

main().finally(() => pool.end())

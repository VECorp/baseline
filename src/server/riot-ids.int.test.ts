// Riot IDs: hosts invite players to lobbies by them, so players sign up with one, and each
// belongs to one player.
import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { playerGames, registrations } from "@/lib/db/schema"
import { saveGameProfile } from "@/server/actions/profile"
import { startRegistration } from "@/server/services/registration"
import { resetDatabase } from "@/test/db"
import { createPlayer, createTournamentFor, registerFree, seedGame } from "@/test/fixtures"
import { actAs } from "@/test/session"

describe("Riot IDs", () => {
  beforeEach(resetDatabase)

  it("are needed to sign up, but a host can still add a player who hasn't added theirs", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "1v1", fee: 0 })
    const player = await createPlayer(game, { riotId: null })

    await expect(
      startRegistration({ userId: player.id, email: player.email }, t.id, { kind: "solo" }, new Date())
    ).rejects.toThrow(/Add your Riot ID/)

    await registerFree(t, player)
    const [registration] = await db.select().from(registrations).where(eq(registrations.userId, player.id))
    expect(registration.status).toBe("confirmed")
  })

  it("are saved tidied up, and belong to one player whatever their case", async () => {
    const game = await seedGame()
    const [ahri, zed] = await Promise.all([createPlayer(game, { riotId: null }), createPlayer(game, { riotId: null })])
    const details = { skillLevelId: game.levels[3].id, position: "Mid", debutYear: 2015 }

    actAs({ id: ahri.id, name: ahri.fullName, email: ahri.email })
    expect(await saveGameProfile({ ...details, riotId: "  Nine Tailed #  KR1 " })).toMatchObject({ ok: true })
    const [saved] = await db.select().from(playerGames).where(eq(playerGames.userId, ahri.id))
    expect(saved.riotId).toBe("Nine Tailed#KR1")

    actAs({ id: zed.id, name: zed.fullName, email: zed.email })
    expect(await saveGameProfile({ ...details, riotId: "nine tailed#kr1" })).toMatchObject({
      ok: false,
      fieldErrors: { riotId: ["Another player already has that Riot ID"] },
    })
    expect(await saveGameProfile({ ...details, riotId: "Nine Tailed" })).toMatchObject({ ok: false })

    // Saving your own again (in another case) is fine.
    actAs({ id: ahri.id, name: ahri.fullName, email: ahri.email })
    expect(await saveGameProfile({ ...details, riotId: "nine tailed#KR1" })).toMatchObject({ ok: true })
  })
})

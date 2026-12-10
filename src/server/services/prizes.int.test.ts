// Baseline's prize rule end to end: the winner takes a share of entry fees,
// paid per player, rounded up to the dollar and capped per player.
import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { entryMembers, payouts } from "@/lib/db/schema"
import { resetDatabase } from "@/test/db"
import { createPlayer, createTournamentFor, divisionsOf, playDivision, registerPaid, seedGame } from "@/test/fixtures"
import { publishDivision } from "./bracket-admin"
import { generateBrackets } from "./brackets"

/** Six $10 doubles players ($60 in entry fees), played to a winner. */
async function playDoubles(prizeCap: number | null) {
  const game = await seedGame()
  const t = await createTournamentFor(game, {
    format: "Doubles",
    fee: 10,
    payoutKind: "percent",
    payoutPlaces: [75],
    prizeCap,
  })
  for (let i = 0; i < 6; i++) await registerPaid(t, await createPlayer(game))
  await generateBrackets(t.id, { actorId: null, auto: false }, new Date())
  const [division] = await divisionsOf(t.id)
  await publishDivision(t.id, division.id, null, new Date())
  await playDivision(division.id)
  const rows = await db.select().from(payouts).where(eq(payouts.tournamentId, t.id))
  const members = rows.length
    ? await db.select().from(entryMembers).where(eq(entryMembers.entryId, rows[0].entryId))
    : []
  return { rows, members }
}

describe("prize rule", () => {
  beforeEach(resetDatabase)

  it("pays the winning team 75% of entry fees, each player's share rounded up to the dollar", async () => {
    // 75% of $60 is $45: $22.50 each, paid as $23 each, so the team's payout is $46.
    const { rows, members } = await playDoubles(50)
    expect(rows).toHaveLength(1)
    expect(members).toHaveLength(2)
    expect(rows[0].amountCents).toBe(4600)
  })

  it("caps each player at the tournament's multiple of the entry fee", async () => {
    // A 1x cap holds each winner to $10, so the team gets $20 of the $45.
    const { rows } = await playDoubles(1)
    expect(rows[0].amountCents).toBe(2000)
  })
})

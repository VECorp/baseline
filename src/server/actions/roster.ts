"use server"

import { refresh } from "next/cache"
import { after } from "next/server"
import { z } from "zod"

import { adminAction, tournamentAction } from "@/server/action"
import { searchPlayersForAdmin } from "@/server/queries/admin-registrations"
import { invitePlayer as invite } from "@/server/services/invites"
import { refundRegistration, refundUnclaimedSeats, sendConfirmation } from "@/server/services/payments"
import { addPlayerDirectly } from "@/server/services/roster"
import { MANUAL_METHODS } from "@/lib/payments/manual"

// A tournament's players, from the organizers' side. Money and adding players
// directly stay with Baseline admins for now; hosts invite players instead.

/** Emails a player a link to sign up (capped per host per day). */
export const invitePlayer = tournamentAction(
  z.object({ tournamentId: z.uuid(), handle: z.string().trim().min(1, "Pick a player").max(40) }),
  { key: "tournamentId", need: "run" },
  async ({ handle }, { user, tournament }) => {
    const result = await invite(tournament.id, handle, user.id, new Date())
    refresh()
    return result
  }
)

export const adminRefundRegistration = tournamentAction(
  z.object({
    registrationId: z.uuid(),
    amountCents: z.number().int().positive().optional(),
    reason: z.string().trim().max(300).optional(),
  }),
  { key: "registrationId", need: "admin" },
  async ({ registrationId, amountCents, reason }, { user, tournament }) => {
    const result = await refundRegistration(tournament.id, registrationId, {
      amountCents,
      reason: reason || null,
      actorId: user.id,
    })
    refresh()
    return result
  }
)

export const adminRefundUnclaimedSeats = tournamentAction(
  z.object({ teamId: z.uuid() }),
  { key: "teamId", need: "admin" },
  async ({ teamId }, { user, tournament }) => {
    const refunded = await refundUnclaimedSeats(tournament.id, teamId, {
      reason: "Refund for team spots nobody claimed",
      actorId: user.id,
    })
    refresh()
    return { refundedCents: refunded }
  }
)

/** Searches every player by name, handle or email (admins only: it shows emails). */
export const adminSearchPlayers = adminAction(z.object({ q: z.string().max(80) }), async ({ q }) =>
  searchPlayersForAdmin(q)
)

export const adminAddRegistration = tournamentAction(
  z.object({
    tournamentId: z.uuid(),
    userId: z.string().min(1),
    source: z.enum(["offline", "comp"]),
    amountCents: z.number().int().min(0).max(10_000_00),
    /** How a player who paid sent the money. */
    method: z.enum(["cash", ...MANUAL_METHODS]).default("cash"),
    teamId: z.uuid().nullable(),
    note: z.string().trim().max(200).optional(),
  }),
  { key: "tournamentId", need: "admin" },
  async (input, { tournament }) => {
    const registrationId = await addPlayerDirectly(
      tournament.id,
      {
        userId: input.userId,
        source: input.source,
        amountCents: input.amountCents,
        method: input.method,
        teamId: input.teamId,
        note: input.note || null,
      },
      new Date()
    )
    after(() => sendConfirmation(registrationId))
    refresh()
    return { registrationId }
  }
)

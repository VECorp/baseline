"use server"

import { refresh } from "next/cache"
import { after } from "next/server"
import { z } from "zod"

import { db } from "@/lib/db"
import { deletePublicFile } from "@/lib/storage"
import { tournamentInputSchema } from "@/lib/tournaments/input"
import { hostAction, tournamentAction } from "@/server/action"
import { storeImage } from "@/server/images"
import { getAppTimezone } from "@/server/queries/settings"
import { moveTournament as move } from "@/server/services/host-admin"
import { cancelTournament as cancel } from "@/server/services/payments"
import { fillOpenSpots } from "@/server/services/waitlist"
import {
  createTournament as create,
  setTournamentCover,
  setTournamentFeatured,
  setTournamentPublished,
  updateTournament as update,
} from "@/server/services/tournaments"

/** A new draft tournament under a host. */
export const createTournament = hostAction(
  z.object({ hostId: z.uuid(), tournament: tournamentInputSchema }),
  { need: "list" },
  async ({ tournament }, { user, host }) => {
    const timeZone = await getAppTimezone()
    return db.transaction((tx) => create(tx, tournament, user.id, timeZone, { hostId: host.id }))
  }
)

export const updateTournament = tournamentAction(
  z.object({ tournamentId: z.uuid(), tournament: tournamentInputSchema }),
  { key: "tournamentId", need: "run" },
  async ({ tournament: input }, { tournament }) => {
    const timeZone = await getAppTimezone()
    const result = await db.transaction((tx) => update(tx, tournament.id, input, timeZone, new Date()))
    // More room (or a later deadline) may let people in from the wait list.
    after(() => fillOpenSpots(tournament.id, new Date()))
    refresh()
    return result
  }
)

/** Puts a draft tournament on the calendar: players can see it and register. */
export const publishTournament = tournamentAction(
  z.object({ tournamentId: z.uuid() }),
  { key: "tournamentId", need: "list" },
  async (_, { tournament }) => {
    await db.transaction((tx) => setTournamentPublished(tx, tournament.id, true, new Date()))
    refresh()
    return { tournamentId: tournament.id }
  }
)

/** Takes a published tournament nobody registered for back to draft. */
export const unpublishTournament = tournamentAction(
  z.object({ tournamentId: z.uuid() }),
  { key: "tournamentId", need: "run" },
  async (_, { tournament }) => {
    await db.transaction((tx) => setTournamentPublished(tx, tournament.id, false, new Date()))
    refresh()
    return { tournamentId: tournament.id }
  }
)

/** Cancels a tournament and refunds everyone, by its host or by a Baseline admin. */
export const cancelTournament = tournamentAction(
  z.object({ tournamentId: z.uuid(), reason: z.string().trim().max(500).optional() }),
  { key: "tournamentId", need: "run" },
  async ({ reason }, { user, tournament }) => {
    const result = await cancel(
      tournament.id,
      reason || null,
      { actorId: user.id, kind: tournament.access === "admin" ? "admin" : "host" },
      new Date()
    )
    refresh()
    return result
  }
)

/** A cover image: the tournament's card and the banner across its page. */
export const uploadTournamentCover = tournamentAction(
  z.object({ tournamentId: z.uuid(), image: z.instanceof(Blob) }),
  { key: "tournamentId", need: "run" },
  async ({ image }, { tournament }) => {
    const stored = await storeImage(
      image,
      { preset: "tournamentCover", key: `tournaments/${tournament.id}/cover.webp` },
      (file) => db.transaction((tx) => setTournamentCover(tx, tournament.id, file))
    )
    refresh()
    return { url: stored.url }
  }
)

export const removeTournamentCover = tournamentAction(
  z.object({ tournamentId: z.uuid() }),
  { key: "tournamentId", need: "run" },
  async (_, { tournament }) => {
    const old = await db.transaction((tx) => setTournamentCover(tx, tournament.id, null))
    await deletePublicFile(old)
    refresh()
  }
)

/** Baseline admins feature a tournament at the top of the home page's list, or take it out. */
export const featureTournament = tournamentAction(
  z.object({ tournamentId: z.uuid(), featured: z.boolean() }),
  { key: "tournamentId", need: "admin" },
  async ({ featured }, { tournament }) => {
    await db.transaction((tx) => setTournamentFeatured(tx, tournament.id, featured, new Date()))
    refresh()
    return { featured }
  }
)

/** Baseline admins hand a tournament that hasn't finished to another host, which runs it from then on. */
export const moveTournament = tournamentAction(
  z.object({ tournamentId: z.uuid(), hostId: z.uuid("Pick a host") }),
  { key: "tournamentId", need: "admin" },
  async ({ hostId }, { tournament }) => {
    const moved = await move(tournament.id, hostId)
    refresh()
    return moved
  }
)

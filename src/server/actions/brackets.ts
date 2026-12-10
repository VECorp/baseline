"use server"

import { refresh } from "next/cache"
import { after } from "next/server"
import { z } from "zod"

import type { MatchKey } from "@/engine"
import { localInputToUtc } from "@/lib/time"
import { tournamentAction } from "@/server/action"
import { getAppTimezone } from "@/server/queries/settings"
import {
  editDivision,
  moveEntryToDivision,
  publishDivision,
  resolveFlag,
  unpublishDivision,
} from "@/server/services/bracket-admin"
import { generateBrackets } from "@/server/services/brackets"
import { notifyBracketPublished, notifyOpponentChanges } from "@/server/services/notifications"
import { previewMatchResult, saveMatchResult } from "@/server/services/results"
import { autoSchedule, setMatchSchedule } from "@/server/services/schedule"

const matchKey = z.string().regex(/^(W|L|GF|P3|RR):\d+:\d+$/) as unknown as z.ZodType<MatchKey>

export const generateTournamentBrackets = tournamentAction(
  z.object({ tournamentId: z.uuid() }),
  { key: "tournamentId", need: "run" },
  async (_, { user, tournament }) => {
    const summary = await generateBrackets(tournament.id, { actorId: user.id, auto: false }, new Date())
    refresh()
    return summary
  }
)

const editSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("swap"), a: z.uuid(), b: z.uuid() }),
  z.object({ op: z.literal("move"), entry: z.uuid(), toSlot: z.number().int().min(0).max(255) }),
  z.object({ op: z.literal("setSeeds"), order: z.array(z.uuid()).max(256), reseat: z.boolean() }),
  z.object({ op: z.literal("add"), entry: z.uuid(), slot: z.number().int().min(0).max(255).optional() }),
  z.object({ op: z.literal("remove"), entry: z.uuid() }),
  z.object({ op: z.literal("reinstate"), entry: z.uuid() }),
  z.object({ op: z.literal("regenerate") }),
])

export const editBracket = tournamentAction(
  z.object({ divisionId: z.uuid(), revision: z.number().int().min(0), edit: editSchema }),
  { key: "divisionId", need: "run" },
  async ({ divisionId, revision, edit }, { user, tournament }) => {
    const result = await editDivision(tournament.id, divisionId, edit, revision, user.id)
    if (result.published && result.changed.length) after(() => notifyOpponentChanges(divisionId, result.changed))
    refresh()
    return { revision: result.revision, warnings: result.warnings }
  }
)

export const moveEntry = tournamentAction(
  z.object({ entryId: z.uuid(), divisionId: z.uuid().nullable() }),
  { key: "entryId", need: "run" },
  async ({ entryId, divisionId }, { user, tournament }) => {
    await moveEntryToDivision(tournament.id, entryId, divisionId, user.id)
    refresh()
    return { entryId }
  }
)

export const publishBracket = tournamentAction(
  z.object({ divisionId: z.uuid() }),
  { key: "divisionId", need: "run" },
  async ({ divisionId }, { user, tournament }) => {
    const result = await publishDivision(tournament.id, divisionId, user.id, new Date())
    after(() => notifyBracketPublished(divisionId))
    refresh()
    return result
  }
)

export const unpublishBracket = tournamentAction(
  z.object({ divisionId: z.uuid() }),
  { key: "divisionId", need: "run" },
  async ({ divisionId }, { user, tournament }) => {
    await unpublishDivision(tournament.id, divisionId, user.id)
    refresh()
    return { divisionId }
  }
)

export const dismissFlag = tournamentAction(
  z.object({ flagId: z.uuid() }),
  { key: "flagId", need: "run" },
  async ({ flagId }, { user, tournament }) => {
    await resolveFlag(tournament.id, flagId, user.id)
    refresh()
    return { flagId }
  }
)

/** Games won by each side in a best-of series. */
const scoreSchema = z.object({
  mode: z.literal("series"),
  a: z.number().int().min(0).max(99),
  b: z.number().int().min(0).max(99),
})

const resultSchema = z
  .object({
    winner: z.uuid(),
    type: z.enum(["played", "walkover", "forfeit", "dq"]),
    score: scoreSchema.optional(),
  })
  .nullable()

export const previewResult = tournamentAction(
  z.object({ divisionId: z.uuid(), matchKey, input: resultSchema }),
  { key: "divisionId", need: "score" },
  async ({ divisionId, matchKey: key, input }, { tournament }) =>
    previewMatchResult(tournament.id, divisionId, key, input)
)

export const saveResult = tournamentAction(
  z.object({
    divisionId: z.uuid(),
    matchKey,
    revision: z.number().int().min(0),
    input: resultSchema,
    confirmInvalidate: z.array(matchKey).max(256),
  }),
  { key: "divisionId", need: "score" },
  async ({ divisionId, matchKey: key, revision, input, confirmInvalidate }, { user, tournament }) => {
    const result = await saveMatchResult({
      tournamentId: tournament.id,
      divisionId,
      matchKey: key,
      input,
      expectedRevision: revision,
      confirmInvalidate,
      actorId: user.id,
      now: new Date(),
    })
    if (result.changed.length) after(() => notifyOpponentChanges(divisionId, result.changed))
    refresh()
    return { revision: result.revision }
  }
)

export const scheduleMatch = tournamentAction(
  z.object({
    matchId: z.uuid(),
    scheduledAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
      .nullable(),
    court: z.string().trim().max(40).nullable(),
  }),
  { key: "matchId", need: "run" },
  async ({ matchId, scheduledAt, court }, { tournament }) => {
    const timeZone = await getAppTimezone()
    await setMatchSchedule(
      tournament.id,
      matchId,
      scheduledAt ? localInputToUtc(scheduledAt, timeZone) : null,
      court || null
    )
    refresh()
    return { matchId }
  }
)

export const autoScheduleDivision = tournamentAction(
  z.object({
    divisionId: z.uuid(),
    start: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
    minutesPerMatch: z.number().int().min(5).max(240),
    courts: z.number().int().min(1).max(32),
    courtLabel: z.string().trim().min(1).max(20),
  }),
  { key: "divisionId", need: "run" },
  async ({ divisionId, start, minutesPerMatch, courts, courtLabel }, { tournament }) => {
    const timeZone = await getAppTimezone()
    const result = await autoSchedule(tournament.id, divisionId, {
      startLocal: start,
      minutesPerMatch,
      courts,
      courtLabel,
      timeZone,
    })
    refresh()
    return result
  }
)

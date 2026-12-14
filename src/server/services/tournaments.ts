import "server-only"

import { and, asc, count, countDistinct, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm"

import type { Executor } from "@/lib/db"
import {
  payoutPlaces,
  registrations,
  skillLevels,
  gameFormats,
  gameModeFormats,
  gameModes,
  games,
  tournaments,
  waitlistEntries,
  type TournamentRules,
} from "@/lib/db/schema"
import { randomSuffix, slugify } from "@/lib/slug"
import type { StoredFile } from "@/lib/storage"
import { localInputToUtc } from "@/lib/time"
import { payoutValuesToStorage, type TournamentInput } from "@/lib/tournaments/input"
import type { Occupancy } from "@/lib/tournaments/registration-state"
import { ActionError, NOT_FOUND } from "@/server/errors"
import { loadPaymentOptions, takesEntryFees } from "@/server/payments/options"
import { officialHostId } from "./baseline"

/**
 * Registrations that hold a spot: confirmed, or still paying with a live hold.
 * A pending registration with no hold end is a Zelle, Venmo, Cash App or PayPal payment the
 * player sent, held until an admin confirms or declines it.
 */
export function activeRegistration(now: Date) {
  return or(
    eq(registrations.status, "confirmed"),
    and(
      eq(registrations.status, "pending"),
      or(isNull(registrations.holdExpiresAt), gt(registrations.holdExpiresAt, now))
    )
  )
}

export async function getOccupancy(tx: Executor, tournamentId: string, now: Date): Promise<Occupancy> {
  const [row] = await tx
    .select({
      teams: countDistinct(registrations.teamId),
      players: sql<number>`count(*) filter (where ${registrations.mode} = 'solo')`.mapWith(Number),
    })
    .from(registrations)
    .where(and(eq(registrations.tournamentId, tournamentId), activeRegistration(now)))
  // A spot offered to someone on the wait list is theirs until the offer runs out.
  const [offers] = await tx
    .select({ n: count() })
    .from(waitlistEntries)
    .where(
      and(
        eq(waitlistEntries.tournamentId, tournamentId),
        isNotNull(waitlistEntries.offerExpiresAt),
        gt(waitlistEntries.offerExpiresAt, now)
      )
    )
  return { teams: row?.teams ?? 0, players: (row?.players ?? 0) + (offers?.n ?? 0) }
}

/** The game's settings for this format and mode, frozen into the tournament. */
async function buildRules(tx: Executor, input: TournamentInput): Promise<TournamentRules & { gameId: string }> {
  const [row] = await tx
    .select({
      gameId: games.id,
      gameName: games.name,
      matchmaking: games.matchmaking,
      minAge: games.minAge,
      formatName: gameFormats.name,
      formatActive: gameFormats.active,
      teamSize: gameFormats.teamSize,
      allowSolo: gameFormats.allowSolo,
      allowTeams: gameFormats.allowTeams,
    })
    .from(gameFormats)
    .innerJoin(games, eq(games.id, gameFormats.gameId))
    .where(eq(gameFormats.id, input.formatId))
    .limit(1)
  if (!row) throw new ActionError("That format no longer exists.", { formatId: ["Pick a format"] })
  if (!row.formatActive) {
    throw new ActionError(`${row.formatName} is no longer offered. Pick another format.`, {
      formatId: ["Pick a format"],
    })
  }
  const [levels, modes] = await Promise.all([
    tx
      .select({ id: skillLevels.id, label: skillLevels.label, rank: skillLevels.rank })
      .from(skillLevels)
      .where(eq(skillLevels.gameId, row.gameId))
      .orderBy(asc(skillLevels.rank)),
    // The court surfaces played in this format.
    tx
      .select({ id: gameModes.id, name: gameModes.name, active: gameModes.active })
      .from(gameModes)
      .innerJoin(
        gameModeFormats,
        and(eq(gameModeFormats.modeId, gameModes.id), eq(gameModeFormats.formatId, input.formatId))
      )
      .where(eq(gameModes.gameId, row.gameId)),
  ])
  const mode = input.modeId ? modes.find((m) => m.id === input.modeId) : undefined
  if (input.modeId && !mode) {
    throw new ActionError(`That court surface isn't played in ${row.formatName}.`, { modeId: ["Pick a court surface"] })
  }
  if (mode && !mode.active) {
    throw new ActionError(`${mode.name} is no longer offered. Pick another court surface.`, {
      modeId: ["Pick a court surface"],
    })
  }
  if (!mode && modes.some((m) => m.active)) {
    throw new ActionError("Pick a court surface.", { modeId: ["Pick a court surface"] })
  }
  return {
    gameId: row.gameId,
    gameName: row.gameName,
    formatName: row.formatName,
    ...(mode ? { modeName: mode.name } : {}),
    teamSize: row.teamSize,
    allowSolo: row.teamSize === 1 || row.allowSolo,
    allowTeams: row.teamSize > 1 && row.allowTeams,
    matchmaking: row.matchmaking,
    skillLevels: levels,
    minAge: row.minAge,
  }
}

async function uniqueSlug(tx: Executor, name: string, startsAt: Date, exceptId?: string) {
  const base = slugify(`${name}-${startsAt.toISOString().slice(0, 7)}`) || "tournament"
  for (const candidate of [base, `${base}-${randomSuffix()}`, `${base}-${randomSuffix(6)}`]) {
    const [taken] = await tx
      .select({ id: tournaments.id })
      .from(tournaments)
      .where(eq(tournaments.slug, candidate))
      .limit(1)
    if (!taken || taken.id === exceptId) return candidate
  }
  throw new ActionError("Couldn't create a unique link for this tournament. Try a different name.")
}

async function replacePayoutPlaces(tx: Executor, tournamentId: string, input: TournamentInput) {
  await tx.delete(payoutPlaces).where(eq(payoutPlaces.tournamentId, tournamentId))
  const places = payoutValuesToStorage(input.payoutKind, input.payoutPlaces)
  if (places.length) await tx.insert(payoutPlaces).values(places.map((p) => ({ ...p, tournamentId })))
}

/**
 * Entry fees need a way to pay (Zelle, Venmo, Cash App or PayPal under Admin > Settings, or the
 * test checkout). Without one every tournament is free and prizes are fixed.
 * Any host can charge: players pay Baseline, and what the fees leave after prizes
 * is split 50/50 between the host and Baseline.
 */
async function assertEntryFeesAllowed(tx: Executor, input: TournamentInput) {
  if (input.entryFee === 0 && input.payoutKind !== "percent") return
  if (takesEntryFees(await loadPaymentOptions(tx))) return
  if (input.entryFee > 0) {
    throw new ActionError(
      "Entry fees aren't available until Baseline turns on Zelle, Venmo, Cash App or PayPal (Admin > Settings).",
      {
        entryFee: ["Not available right now"],
      }
    )
  }
  throw new ActionError("Prizes can't come from entry fees while entry is free. Use fixed prizes.", {
    payoutKind: ["Use fixed prizes while entry is free"],
  })
}

/**
 * Creates a tournament as a draft. It belongs to `hostId`, or to Baseline's
 * official host (admins' tournaments).
 */
export async function createTournament(
  tx: Executor,
  input: TournamentInput,
  createdBy: string | null,
  timeZone: string,
  { hostId: forHost }: { hostId?: string } = {}
) {
  const hostId = forHost ?? (await officialHostId(tx))
  await assertEntryFeesAllowed(tx, input)
  const { gameId, ...rules } = await buildRules(tx, input)
  const startsAt = localInputToUtc(input.startsAt, timeZone)
  const [created] = await tx
    .insert(tournaments)
    .values({
      slug: await uniqueSlug(tx, input.name, startsAt),
      name: input.name,
      hostId,
      gameId: gameId,
      formatId: input.formatId,
      modeId: input.modeId,
      description: input.description,
      startsAt,
      registrationDeadline: localInputToUtc(input.registrationDeadline, timeZone),
      venueDetails: input.venueDetails,
      streamUrl: input.streamUrl,
      maxEntries: input.maxEntries,
      entryFeeCents: Math.round(input.entryFee * 100),
      payoutKind: input.payoutKind,
      prizeCapMultiple: input.payoutKind === "percent" ? input.prizeCapMultiple : null,
      prizeNote: input.prizeNote,
      thirdPlaceMatch: input.thirdPlaceMatch,
      drawMode: input.drawMode,
      tier: input.tier === "open" ? null : input.tier,
      scoring: input.scoring,
      rules,
      createdBy,
    })
    .returning({ id: tournaments.id, slug: tournaments.slug })
  await replacePayoutPlaces(tx, created.id, input)
  return created
}

export async function updateTournament(tx: Executor, id: string, input: TournamentInput, timeZone: string, now: Date) {
  const [current] = await tx.select().from(tournaments).where(eq(tournaments.id, id)).for("update").limit(1)
  if (!current) throw new ActionError("That tournament no longer exists.")
  await assertEntryFeesAllowed(tx, input)
  if (current.status === "completed" || current.status === "canceled") {
    throw new ActionError(`This tournament is ${current.status}; it can't be edited.`)
  }

  const [registered] = await tx
    .select({ n: count() })
    .from(registrations)
    .where(and(eq(registrations.tournamentId, id), activeRegistration(now)))
  const hasRegistrations = registered.n > 0
  const entryFeeCents = Math.round(input.entryFee * 100)
  if (hasRegistrations) {
    if (input.formatId !== current.formatId) {
      throw new ActionError("Players have registered, so the format and court surface can't change.", {
        formatId: ["Locked: players registered"],
      })
    }
    if (input.modeId !== current.modeId) {
      throw new ActionError("Players have registered, so the format and court surface can't change.", {
        modeId: ["Locked: players registered"],
      })
    }
    if (entryFeeCents !== current.entryFeeCents) {
      throw new ActionError("Players have already paid, so the entry fee can't change.", {
        entryFee: ["Locked: players paid"],
      })
    }
    const occupancy = await getOccupancy(tx, id, now)
    const teamSize = current.rules.teamSize
    if (input.maxEntries * teamSize < occupancy.teams * teamSize + occupancy.players) {
      throw new ActionError("That's fewer spots than people already registered.", {
        maxEntries: ["Below current registrations"],
      })
    }
  }
  if (current.status === "in_progress") {
    const startsAt = localInputToUtc(input.startsAt, timeZone)
    if (
      input.maxEntries !== current.maxEntries ||
      input.thirdPlaceMatch !== current.thirdPlaceMatch ||
      input.drawMode !== current.drawMode ||
      startsAt.getTime() !== current.startsAt.getTime()
    ) {
      // Brackets are live; structural settings are frozen.
      throw new ActionError("Brackets are already live. Only the description, join details and prizes can change now.")
    }
  }

  // A player who signed up under one level isn't moved out of it.
  if (hasRegistrations && (input.tier === "open" ? null : input.tier) !== current.tier) {
    throw new ActionError("Players already signed up at this level, so it can't change now.", {
      tier: ["Players already signed up"],
    })
  }

  // Once players are in, the rules they signed up under stay frozen.
  const { gameId, ...rules } =
    hasRegistrations && current.status !== "draft"
      ? { gameId: current.gameId, ...current.rules }
      : await buildRules(tx, input)
  const startsAt = localInputToUtc(input.startsAt, timeZone)
  await tx
    .update(tournaments)
    .set({
      slug:
        input.name !== current.name && current.status === "draft"
          ? await uniqueSlug(tx, input.name, startsAt, id)
          : current.slug,
      name: input.name,
      gameId: gameId,
      formatId: input.formatId,
      modeId: input.modeId,
      description: input.description,
      startsAt,
      registrationDeadline: localInputToUtc(input.registrationDeadline, timeZone),
      venueDetails: input.venueDetails,
      streamUrl: input.streamUrl,
      maxEntries: input.maxEntries,
      entryFeeCents,
      payoutKind: input.payoutKind,
      prizeCapMultiple: input.payoutKind === "percent" ? input.prizeCapMultiple : null,
      prizeNote: input.prizeNote,
      thirdPlaceMatch: input.thirdPlaceMatch,
      drawMode: input.drawMode,
      tier: input.tier === "open" ? null : input.tier,
      scoring: input.scoring,
      rules,
    })
    .where(eq(tournaments.id, id))
  await replacePayoutPlaces(tx, id, input)
  return { id, slug: current.slug }
}

export async function setTournamentPublished(tx: Executor, id: string, publish: boolean, now: Date) {
  const [current] = await tx.select().from(tournaments).where(eq(tournaments.id, id)).for("update").limit(1)
  if (!current) throw new ActionError("That tournament no longer exists.")
  if (publish) {
    if (current.status !== "draft") throw new ActionError("Only draft tournaments can be published.")
    if (current.registrationDeadline <= now)
      throw new ActionError("The registration deadline has already passed. Move it later first.")
    await tx.update(tournaments).set({ status: "published", publishedAt: now }).where(eq(tournaments.id, id))
  } else {
    if (current.status !== "published") throw new ActionError("Only published tournaments can go back to draft.")
    const [registered] = await tx
      .select({ n: count() })
      .from(registrations)
      .where(and(eq(registrations.tournamentId, id), inArray(registrations.status, ["pending", "confirmed"])))
    if (registered.n > 0)
      throw new ActionError("Players have registered. Cancel the tournament instead to refund them.")
    // A draft isn't on the site, so it isn't on the home page either.
    await tx
      .update(tournaments)
      .set({ status: "draft", publishedAt: null, featuredAt: null })
      .where(eq(tournaments.id, id))
  }
}

/** Features a published tournament at the top of the home page's list (newest picks first), or takes it out. */
export async function setTournamentFeatured(tx: Executor, id: string, featured: boolean, now: Date) {
  const [current] = await tx
    .select({ status: tournaments.status, featuredAt: tournaments.featuredAt })
    .from(tournaments)
    .where(eq(tournaments.id, id))
    .for("update")
    .limit(1)
  if (!current) throw new ActionError(NOT_FOUND)
  if (featured && current.status !== "published" && current.status !== "in_progress") {
    throw new ActionError(
      current.status === "draft"
        ? "Publish it first: only tournaments on the site can be featured."
        : "It's over, so it can't be featured anymore."
    )
  }
  if (featured === (current.featuredAt !== null)) return
  await tx
    .update(tournaments)
    .set({ featuredAt: featured ? now : null })
    .where(eq(tournaments.id, id))
}

/** Points a tournament at a new cover (or none); returns the old file's key, to delete after this commits. */
export async function setTournamentCover(tx: Executor, tournamentId: string, file: StoredFile | null) {
  const [current] = await tx
    .select({ coverKey: tournaments.coverKey })
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .for("update")
    .limit(1)
  if (!current) throw new ActionError(NOT_FOUND)
  await tx
    .update(tournaments)
    .set({ coverUrl: file?.url ?? null, coverKey: file?.key ?? null })
    .where(eq(tournaments.id, tournamentId))
  return current.coverKey
}

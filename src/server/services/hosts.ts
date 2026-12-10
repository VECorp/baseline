import "server-only"

import { and, count, eq, isNotNull, isNull, ne, sql } from "drizzle-orm"

import { HostTeamInviteEmail } from "@/emails/host-emails"
import { db, type Executor } from "@/lib/db"
import { hostMembers, hosts, playerProfiles, user } from "@/lib/db/schema"
import { env } from "@/lib/env"
import {
  ROLE_DESCRIPTION,
  ROLE_WITH_ARTICLE,
  type HostPageInput,
  type HostRoleName,
  type NewHostInput,
} from "@/lib/hosts/input"
import { manageHostPath } from "@/lib/hosts/paths"
import type { StoredFile } from "@/lib/storage"
import { ActionError, NOT_FOUND } from "@/server/errors"
import { notify } from "./notify"

/** Host pages one player can own (Baseline admins have no limit). */
export const MAX_OWNED_HOSTS = 5
/** Team invites a host can have waiting at once, so nobody gets flooded with them. */
export const MAX_PENDING_TEAM_INVITES = 20

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name

export async function isHostHandleTaken(tx: Executor, handle: string) {
  const [row] = await tx
    .select({ id: hosts.id })
    .from(hosts)
    .where(eq(sql`lower(${hosts.handle})`, handle.toLowerCase()))
    .limit(1)
  return Boolean(row)
}

const HANDLE_TAKEN = () => new ActionError("That handle is taken.", { handle: ["That handle is taken"] })

/**
 * Creates a host page, with its creator as its first owner. Hosts a Baseline
 * admin creates are verified (admins vouch for them); anyone else's start
 * unverified.
 */
export async function createHost(
  tx: Executor,
  input: NewHostInput,
  creator: { id: string; role: "user" | "admin" },
  now: Date
) {
  if (creator.role !== "admin") {
    // One at a time per person, so two at once can't both slip under the cap.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`host-owner:${creator.id}`}))`)
    const [owned] = await tx
      .select({ n: count() })
      .from(hostMembers)
      .where(and(eq(hostMembers.userId, creator.id), eq(hostMembers.role, "owner"), isNotNull(hostMembers.acceptedAt)))
    if (owned.n >= MAX_OWNED_HOSTS) {
      throw new ActionError(`You already own ${MAX_OWNED_HOSTS} host pages, the most one person can.`)
    }
  }
  if (await isHostHandleTaken(tx, input.handle)) throw HANDLE_TAKEN()
  const [host] = await tx
    .insert(hosts)
    .values({
      handle: input.handle,
      name: input.name,
      bio: input.bio,
      verified: creator.role === "admin",
      createdBy: creator.id,
    })
    // Someone took the handle a moment ago.
    .onConflictDoNothing()
    .returning({ id: hosts.id, handle: hosts.handle })
  if (!host) throw HANDLE_TAKEN()
  await tx.insert(hostMembers).values({ hostId: host.id, userId: creator.id, role: "owner", acceptedAt: now })
  return host
}

export async function updateHostPage(tx: Executor, hostId: string, input: HostPageInput) {
  const [updated] = await tx
    .update(hosts)
    .set({ name: input.name, bio: input.bio })
    .where(eq(hosts.id, hostId))
    .returning({ id: hosts.id })
  if (!updated) throw new ActionError(NOT_FOUND)
}

export type HostImageKind = "avatar" | "banner"

/** Points the host at a new avatar or banner (or none); returns the old file's key, to delete after this commits. */
export async function setHostImage(tx: Executor, hostId: string, kind: HostImageKind, file: StoredFile | null) {
  const [current] = await tx
    .select({ avatarKey: hosts.avatarKey, bannerKey: hosts.bannerKey })
    .from(hosts)
    .where(eq(hosts.id, hostId))
    .for("update")
    .limit(1)
  if (!current) throw new ActionError(NOT_FOUND)
  await tx
    .update(hosts)
    .set(
      kind === "avatar"
        ? { avatarUrl: file?.url ?? null, avatarKey: file?.key ?? null }
        : { bannerUrl: file?.url ?? null, bannerKey: file?.key ?? null }
    )
    .where(eq(hosts.id, hostId))
  return kind === "avatar" ? current.avatarKey : current.bannerKey
}

/** Locks a host's row, so its team changes one at a time (and never loses its last owner). */
async function lockHost(tx: Executor, hostId: string) {
  const [host] = await tx
    .select({ id: hosts.id, handle: hosts.handle, name: hosts.name, official: hosts.official })
    .from(hosts)
    .where(eq(hosts.id, hostId))
    .for("update")
    .limit(1)
  if (!host) throw new ActionError(NOT_FOUND)
  return host
}

async function memberOf(tx: Executor, hostId: string, userId: string) {
  const [member] = await tx
    .select({ role: hostMembers.role, acceptedAt: hostMembers.acceptedAt, invitedBy: hostMembers.invitedBy })
    .from(hostMembers)
    .where(and(eq(hostMembers.hostId, hostId), eq(hostMembers.userId, userId)))
    .limit(1)
  return member ?? null
}

/** Refuses with `message` unless someone other than `userId` is an owner who accepted. */
async function assertAnotherOwner(tx: Executor, hostId: string, userId: string, message: string) {
  const [others] = await tx
    .select({ n: count() })
    .from(hostMembers)
    .where(
      and(
        eq(hostMembers.hostId, hostId),
        eq(hostMembers.role, "owner"),
        isNotNull(hostMembers.acceptedAt),
        ne(hostMembers.userId, userId)
      )
    )
  if (!others.n) throw new ActionError(message)
}

/** A player's name as people know it: their card's, or their account's. */
async function displayName(tx: Executor, userId: string) {
  const [row] = await tx
    .select({ name: sql<string>`coalesce(${playerProfiles.fullName}, ${user.name})` })
    .from(user)
    .leftJoin(playerProfiles, eq(playerProfiles.userId, user.id))
    .where(eq(user.id, userId))
    .limit(1)
  return row?.name ?? "Someone"
}

/**
 * Invites a player (by handle) to the host's team. They join once they accept,
 * from their notifications or the workspace.
 */
export async function inviteTeamMember(
  hostId: string,
  { handle, role }: { handle: string; role: HostRoleName },
  invitedBy: string
) {
  const invite = await db.transaction(async (tx) => {
    const host = await lockHost(tx, hostId)
    if (host.official) {
      throw new ActionError("Baseline's own tournaments are run by its admins, so it has no team to join.")
    }
    const [person] = await tx
      .select({ userId: user.id, email: user.email, name: playerProfiles.fullName, banned: user.banned })
      .from(playerProfiles)
      .innerJoin(user, eq(user.id, playerProfiles.userId))
      .where(
        and(
          eq(sql`lower(${playerProfiles.handle})`, handle.trim().replace(/^@/, "").toLowerCase()),
          isNotNull(playerProfiles.completedAt)
        )
      )
      .limit(1)
    if (!person || person.banned) throw new ActionError("We couldn't find a player with that handle.")
    const existing = await memberOf(tx, hostId, person.userId)
    if (existing) {
      throw new ActionError(
        existing.acceptedAt ? `${person.name} is already on the team.` : `${person.name} is already invited.`
      )
    }
    const [pending] = await tx
      .select({ n: count() })
      .from(hostMembers)
      .where(and(eq(hostMembers.hostId, hostId), isNull(hostMembers.acceptedAt)))
    if (pending.n >= MAX_PENDING_TEAM_INVITES) {
      throw new ActionError(
        `${host.name} has ${MAX_PENDING_TEAM_INVITES} invites waiting for an answer. Cancel some before sending more.`
      )
    }
    await tx.insert(hostMembers).values({ hostId, userId: person.userId, role, invitedBy })
    return { host, person, inviterName: await displayName(tx, invitedBy) }
  })

  // Only once it's saved, so nobody hears about an invite that didn't happen.
  const url = `${env.APP_URL}/manage`
  await notify({
    userId: invite.person.userId,
    kind: "host",
    title: `Join ${invite.host.name}`,
    body: `${invite.inviterName} invited you to join ${invite.host.name} as ${ROLE_WITH_ARTICLE[role]}.`,
    href: "/manage",
    email: {
      to: invite.person.email,
      subject: `${invite.inviterName} invited you to join ${invite.host.name}`,
      react: HostTeamInviteEmail({
        name: firstName(invite.person.name),
        inviterName: invite.inviterName,
        hostName: invite.host.name,
        roleWithArticle: ROLE_WITH_ARTICLE[role],
        roleDescription: ROLE_DESCRIPTION[role],
        url,
        appUrl: env.APP_URL,
      }),
    },
  })
  return { name: invite.person.name }
}

/** The invited player accepts (joins the team) or declines (the invite goes away). */
export async function answerTeamInvite(userId: string, hostId: string, accept: boolean, now: Date) {
  const answered = await db.transaction(async (tx) => {
    const host = await lockHost(tx, hostId)
    const invite = await memberOf(tx, hostId, userId)
    if (!invite) throw new ActionError("That invite was canceled.")
    if (invite.acceptedAt) throw new ActionError(`You're already on the ${host.name} team.`)
    const where = and(eq(hostMembers.hostId, hostId), eq(hostMembers.userId, userId))
    if (accept) await tx.update(hostMembers).set({ acceptedAt: now }).where(where)
    else await tx.delete(hostMembers).where(where)
    return { host, invitedBy: invite.invitedBy, name: await displayName(tx, userId) }
  })
  if (accept && answered.invitedBy) {
    await notify({
      userId: answered.invitedBy,
      kind: "host",
      title: `${answered.name} joined ${answered.host.name}`,
      body: `${answered.name} accepted your invite to the team.`,
      href: manageHostPath(answered.host.handle, "members"),
      email: null,
    })
  }
  return { handle: answered.host.handle, name: answered.host.name }
}

/** Changes a member's role (or the role a pending invite offers). The team always keeps an owner. */
export async function changeTeamRole(hostId: string, userId: string, role: HostRoleName) {
  await db.transaction(async (tx) => {
    await lockHost(tx, hostId)
    const member = await memberOf(tx, hostId, userId)
    if (!member) throw new ActionError(NOT_FOUND)
    if (member.role === role) return
    if (member.role === "owner" && member.acceptedAt) {
      await assertAnotherOwner(tx, hostId, userId, "Every host needs an owner. Make someone else an owner first.")
    }
    await tx
      .update(hostMembers)
      .set({ role })
      .where(and(eq(hostMembers.hostId, hostId), eq(hostMembers.userId, userId)))
  })
}

/**
 * Takes someone off the team, or cancels their invite. `leaving`: they're
 * taking themselves off. The last owner can do neither.
 */
export async function removeTeamMember(hostId: string, userId: string, { leaving }: { leaving: boolean }) {
  const removed = await db.transaction(async (tx) => {
    const host = await lockHost(tx, hostId)
    const member = await memberOf(tx, hostId, userId)
    if (!member) throw new ActionError(leaving ? `You're not on the ${host.name} team.` : NOT_FOUND)
    if (member.role === "owner" && member.acceptedAt) {
      await assertAnotherOwner(
        tx,
        hostId,
        userId,
        leaving
          ? "You're the only owner. Make someone else an owner before you leave."
          : "Every host needs an owner. Make someone else an owner first."
      )
    }
    await tx.delete(hostMembers).where(and(eq(hostMembers.hostId, hostId), eq(hostMembers.userId, userId)))
    return { host, joined: member.acceptedAt !== null }
  })
  if (removed.joined && !leaving) {
    await notify({
      userId,
      kind: "host",
      title: `You're no longer on the ${removed.host.name} team`,
      body: `An owner of ${removed.host.name} took you off its team.`,
      href: null,
      email: null,
    })
  }
}

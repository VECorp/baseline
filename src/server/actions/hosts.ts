"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import { db } from "@/lib/db"
import { HOST_ROLES, hostHandleSchema, hostPageSchema, newHostSchema } from "@/lib/hosts/input"
import { deletePublicFile } from "@/lib/storage"
import { ActionError, hostAction, userAction } from "@/server/action"
import { canCreateHost } from "@/server/authz"
import { CONFIRM_EMAIL_FIRST } from "@/server/confirm-email"
import { storeImage } from "@/server/images"
import {
  answerTeamInvite,
  changeTeamRole,
  createHost as create,
  inviteTeamMember,
  isHostHandleTaken,
  removeTeamMember,
  setHostImage,
  updateHostPage as update,
} from "@/server/services/hosts"

/** Whether a handle is free, as someone types it. */
export const checkHostHandle = userAction(z.object({ handle: z.string() }), async ({ handle }) => {
  const parsed = hostHandleSchema.safeParse(handle)
  if (!parsed.success) return { available: false, reason: parsed.error.issues[0]?.message ?? "Invalid handle" }
  const taken = await isHostHandleTaken(db, parsed.data)
  return { available: !taken, reason: taken ? "That handle is taken" : null }
})

/** A new host page, run by the person who creates it. */
export const createHost = userAction(newHostSchema, async (input, { user }) => {
  if (!(await canCreateHost(user))) {
    throw new ActionError(
      user.emailVerified ? "Hosting is invite-only for now. Baseline sets up new hosts." : CONFIRM_EMAIL_FIRST
    )
  }
  const host = await db.transaction((tx) => create(tx, input, user, new Date()))
  return { handle: host.handle }
})

export const updateHostPage = hostAction(
  z.object({ hostId: z.uuid(), page: hostPageSchema }),
  { need: "own" },
  async ({ page }, { host }) => {
    await db.transaction((tx) => update(tx, host.id, page))
    refresh()
  }
)

const imageKind = z.enum(["avatar", "banner"])

export const uploadHostImage = hostAction(
  z.object({ hostId: z.uuid(), kind: imageKind, image: z.instanceof(Blob) }),
  { need: "own" },
  async ({ kind, image }, { host }) => {
    const stored = await storeImage(
      image,
      { preset: kind === "avatar" ? "hostAvatar" : "hostBanner", key: `hosts/${host.id}/${kind}.webp` },
      (file) => db.transaction((tx) => setHostImage(tx, host.id, kind, file))
    )
    refresh()
    return { url: stored.url }
  }
)

export const removeHostImage = hostAction(
  z.object({ hostId: z.uuid(), kind: imageKind }),
  { need: "own" },
  async ({ kind }, { host }) => {
    const old = await db.transaction((tx) => setHostImage(tx, host.id, kind, null))
    await deletePublicFile(old)
    refresh()
  }
)

export const inviteToTeam = hostAction(
  z.object({ hostId: z.uuid(), handle: z.string().trim().min(1, "Pick a player").max(40), role: z.enum(HOST_ROLES) }),
  { need: "own" },
  async ({ handle, role }, { user, host }) => {
    const result = await inviteTeamMember(host.id, { handle, role }, user.id)
    refresh()
    return result
  }
)

export const changeTeamMemberRole = hostAction(
  z.object({ hostId: z.uuid(), userId: z.string().min(1), role: z.enum(HOST_ROLES) }),
  { need: "own" },
  async ({ userId, role }, { host }) => {
    await changeTeamRole(host.id, userId, role)
    refresh()
  }
)

/** Takes someone off the team, or cancels their invite. */
export const removeFromTeam = hostAction(
  z.object({ hostId: z.uuid(), userId: z.string().min(1) }),
  { need: "own" },
  async ({ userId }, { user, host }) => {
    await removeTeamMember(host.id, userId, { leaving: userId === user.id })
    refresh()
  }
)

/** A member takes themselves off the team. */
export const leaveTeam = hostAction(z.object({ hostId: z.uuid() }), { need: "view" }, async (_, { user, host }) => {
  await removeTeamMember(host.id, user.id, { leaving: true })
  return { name: host.name }
})

/**
 * The invited player answers a team invite. They aren't a member until they
 * accept, so this checks the invite itself rather than their role.
 */
export const answerHostInvite = userAction(
  z.object({ hostId: z.uuid(), accept: z.boolean() }),
  async ({ hostId, accept }, { user }) => {
    if (!user.emailVerified) {
      throw new ActionError(CONFIRM_EMAIL_FIRST)
    }
    const result = await answerTeamInvite(user.id, hostId, accept, new Date())
    refresh()
    return result
  }
)

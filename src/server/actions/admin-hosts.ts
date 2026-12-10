"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import { adminAction } from "@/server/action"
import { searchHostsToMoveTo } from "@/server/queries/admin-hosts"
import { reinstateHost as reinstate, setHostVerified, suspendHost as suspend } from "@/server/services/host-admin"
import { voidStrike as voidOne } from "@/server/services/strikes"

/** Gives a host the verified badge, or takes it away. */
export const verifyHost = adminAction(
  z.object({ hostId: z.uuid(), verified: z.boolean() }),
  async ({ hostId, verified }) => {
    const result = await setHostVerified(hostId, verified)
    refresh()
    return result
  }
)

const reason = z.string().trim().min(3, "Say why, for the host's team").max(500, "At most 500 characters")

/** Suspends a host: its team can't open the workspace, and Baseline runs its tournaments. */
export const suspendHost = adminAction(z.object({ hostId: z.uuid(), reason }), async ({ hostId, reason }) => {
  const result = await suspend(hostId, reason, new Date())
  refresh()
  return result
})

/** Makes a paused or suspended host active again. */
export const reinstateHost = adminAction(z.object({ hostId: z.uuid() }), async ({ hostId }) => {
  const result = await reinstate(hostId, new Date())
  refresh()
  return result
})

/** Voids a strike (e.g. after a real emergency), saying why for other admins. */
export const voidStrike = adminAction(
  z.object({
    strikeId: z.uuid(),
    note: z.string().trim().min(3, "Say why, for other admins").max(500, "At most 500 characters"),
  }),
  async ({ strikeId, note }, { user }) => {
    const result = await voidOne(strikeId, note, user.id, new Date())
    refresh()
    return result
  }
)

/** Active hosts a tournament could move to, as an admin types. */
export const findHostsToMoveTo = adminAction(
  z.object({ q: z.string().trim().max(60), exclude: z.uuid().optional() }),
  async ({ q, exclude }) => searchHostsToMoveTo(q, { exclude })
)

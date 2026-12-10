"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import { adminAction } from "@/server/action"
import { resolveReport as resolve } from "@/server/services/reports"

/** An admin dismisses a player's report, or upholds it (a strike for the host). */
export const resolveReport = adminAction(
  z.object({
    reportId: z.uuid(),
    outcome: z.enum(["dismissed", "upheld"]),
    note: z
      .string()
      .trim()
      .max(500, "At most 500 characters")
      .optional()
      .transform((v) => v || null),
  }),
  async ({ reportId, outcome, note }, { user }) => {
    const result = await resolve(reportId, { outcome, note }, user.id, new Date())
    refresh()
    return result
  }
)

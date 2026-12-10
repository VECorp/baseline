import { eq } from "drizzle-orm"
import { notFound, permanentRedirect } from "next/navigation"
import { z } from "zod"

import { db } from "@/lib/db"
import { hosts, tournaments } from "@/lib/db/schema"
import { manageTournamentPath, type TournamentSection } from "@/lib/hosts/paths"
import { getCurrentUser } from "@/server/session"

/** Where the old admin tabs live in the host workspace. */
const MOVED: Record<string, TournamentSection | undefined> = {
  registrations: "registrations",
  bracket: "bracket",
  payouts: "prizes",
  edit: "settings",
}

/**
 * Tournaments moved from /admin/tournaments/{id} to their host's workspace.
 * Old links (bookmarks, emails) go there for good; like the rest of the old
 * admin area, everyone but admins gets a 404.
 */
export async function GET(_request: Request, ctx: RouteContext<"/admin/tournaments/[id]/[[...section]]">) {
  const { id, section = [] } = await ctx.params
  const user = await getCurrentUser()
  if (user?.role !== "admin" || !z.uuid().safeParse(id).success || section.length > 1) notFound()
  const tab = section[0]
  if (tab !== undefined && !(tab in MOVED)) notFound()
  const [row] = await db
    .select({ handle: hosts.handle })
    .from(tournaments)
    .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
    .where(eq(tournaments.id, id))
    .limit(1)
  if (!row) notFound()
  permanentRedirect(manageTournamentPath(row.handle, id, tab ? MOVED[tab] : undefined))
}

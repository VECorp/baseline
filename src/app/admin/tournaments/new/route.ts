import { notFound, permanentRedirect } from "next/navigation"

import { manageHostPath } from "@/lib/hosts/paths"
import { getOfficialHost } from "@/server/queries/hosts"
import { getCurrentUser } from "@/server/session"

/** Admins create Baseline's own tournaments in its workspace now. */
export async function GET() {
  const user = await getCurrentUser()
  if (user?.role !== "admin") notFound()
  const official = await getOfficialHost()
  if (!official) notFound()
  permanentRedirect(manageHostPath(official.handle, "tournaments/new"))
}

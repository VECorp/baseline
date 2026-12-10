import { prizeSnapshot } from "@/lib/tournaments/prizes"
import { getTournamentBySlug } from "@/server/queries/tournaments"

/** The live prize total for a tournament page, polled while registration is open. */
export async function GET(_request: Request, { params }: RouteContext<"/api/tournaments/[slug]/prize">) {
  const { slug } = await params
  const t = await getTournamentBySlug(slug)
  if (!t) return Response.json({ error: "Not found" }, { status: 404 })
  return Response.json(prizeSnapshot(t), { headers: { "Cache-Control": "no-store" } })
}

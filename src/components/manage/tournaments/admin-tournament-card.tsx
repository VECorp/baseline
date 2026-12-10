import { MoveTournamentButton } from "@/components/admin/hosts/move-tournament-button"
import { FeatureToggle } from "@/components/admin/feature-toggle"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

/** What only Baseline admins do with a tournament: feature it on the home page, or hand it to another host. */
export function AdminTournamentCard({
  tournament,
  host,
}: {
  tournament: { id: string; name: string; status: string; featured: boolean; entryFeeCents: number }
  host: { id: string; name: string; official: boolean }
}) {
  const listed = tournament.status === "published" || tournament.status === "in_progress"
  // Players pay Baseline, so a tournament with an entry fee can't leave its own host.
  const movable = !(host.official && tournament.entryFeeCents > 0)
  return (
    <Card className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Baseline admin</CardTitle>
        <CardDescription>Only admins see this.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        <div className="flex items-center justify-between gap-4 pb-4">
          <div className="min-w-0 text-sm">
            <p className="font-medium">Featured on the home page</p>
            <p className="text-muted-foreground">
              {listed
                ? tournament.featured
                  ? "It's in the home page's carousel."
                  : "Star it to put it in the home page's carousel."
                : "Publish it first: only tournaments on the site can be featured."}
            </p>
          </div>
          {listed ? (
            <FeatureToggle tournamentId={tournament.id} name={tournament.name} featured={tournament.featured} />
          ) : null}
        </div>
        <div className="flex items-center justify-between gap-4 pt-4">
          <div className="min-w-0 text-sm">
            <p className="font-medium">Host</p>
            <p className="text-muted-foreground">
              {movable
                ? `${host.name} runs it. Move it to hand it to another host.`
                : `${host.name} runs it. It has an entry fee, so it stays with Baseline.`}
            </p>
          </div>
          {movable ? (
            <MoveTournamentButton
              tournament={{ id: tournament.id, name: tournament.name, paid: tournament.entryFeeCents > 0 }}
              currentHost={{ id: host.id, name: host.name }}
              follow
            />
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}

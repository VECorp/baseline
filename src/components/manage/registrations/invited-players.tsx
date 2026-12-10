import { PlayerAvatar } from "@/components/player/player-avatar"
import { Badge } from "@/components/ui/badge"
import { formatDateTime, pluralize } from "@/lib/format"
import type { TournamentInvite } from "@/server/queries/hosts"

/** Who the host invited, and whether they've signed up yet. */
export function InvitedPlayers({ invites, timezone }: { invites: TournamentInvite[]; timezone: string }) {
  const joined = invites.filter((i) => i.registered).length
  return (
    <section aria-labelledby="invited-heading" className="overflow-hidden rounded-xl border bg-card">
      <h2 id="invited-heading" className="flex items-baseline justify-between border-b px-4 py-3 text-sm font-medium">
        Invited
        <span className="font-normal text-muted-foreground">
          {pluralize(invites.length, "player")} · {joined} signed up
        </span>
      </h2>
      <ul className="divide-y">
        {invites.map((invite) => (
          <li key={invite.userId} className="flex items-center gap-3 px-4 py-2.5">
            <PlayerAvatar name={invite.name} photoUrl={invite.photoUrl} className="size-8" />
            <span className="grid min-w-0 flex-1 leading-tight">
              <span className="truncate text-sm font-medium">{invite.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {formatDateTime(invite.sentAt, timezone)}
                {invite.sentBy ? ` · by ${invite.sentBy}` : ""}
              </span>
            </span>
            {invite.registered ? (
              <Badge variant="outline">Signed up</Badge>
            ) : (
              <Badge variant="secondary">Invited</Badge>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

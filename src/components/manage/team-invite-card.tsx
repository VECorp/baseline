"use client"

import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { toast } from "sonner"

import { HostAvatar } from "@/components/hosts/host-avatar"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { ROLE_DESCRIPTION, ROLE_WITH_ARTICLE, type HostRoleName } from "@/lib/hosts/input"
import { manageHostPath } from "@/lib/hosts/paths"
import { answerHostInvite } from "@/server/actions/hosts"

/** An invite to join a host's team, with its answer. */
export function TeamInviteCard({
  host,
  role,
  invitedBy,
}: {
  host: { id: string; handle: string; name: string; avatarUrl: string | null }
  role: HostRoleName
  invitedBy: string | null
}) {
  const router = useRouter()
  const [pending, start] = useTransition()

  function answer(accept: boolean) {
    start(async () => {
      const result = await answerHostInvite({ hostId: host.id, accept })
      if (!result.ok) return void toast.error(result.error)
      if (accept) {
        toast.success(`Welcome to ${result.data.name}`)
        router.push(manageHostPath(result.data.handle))
      } else {
        toast.success("Invite declined")
      }
    })
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <HostAvatar host={host} size="md" />
        <div className="min-w-0">
          <p className="font-medium">
            {invitedBy ? `${invitedBy} invited you to join ` : "You're invited to join "}
            {host.name} as {ROLE_WITH_ARTICLE[role]}.
          </p>
          <p className="text-sm text-muted-foreground">{ROLE_DESCRIPTION[role]}</p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        {pending ? <Spinner className="self-center text-muted-foreground" /> : null}
        <Button variant="outline" onClick={() => answer(false)} disabled={pending}>
          Decline
        </Button>
        <Button onClick={() => answer(true)} disabled={pending}>
          Join the team
        </Button>
      </div>
    </div>
  )
}

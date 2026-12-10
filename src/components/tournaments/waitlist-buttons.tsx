"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { FormError } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { joinTournamentWaitlist, leaveTournamentWaitlist } from "@/server/actions/waitlist"

/** Join the wait list of a full tournament. */
export function JoinWaitlistButton({ tournamentId }: { tournamentId: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function join() {
    setError(null)
    startTransition(async () => {
      const result = await joinTournamentWaitlist({ tournamentId })
      if (!result.ok) return setError(result.error)
      toast.success(`You're on the wait list (#${result.data.position})`)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <FormError message={error} />
      <Button size="lg" variant="brand" className="h-11 w-full text-[0.95rem]" onClick={join} disabled={pending}>
        {pending ? <Spinner data-icon="inline-start" /> : null}
        Join the wait list
      </Button>
    </div>
  )
}

/** Give up a place on the wait list (or a spot held from it). */
export function LeaveWaitlistButton({
  tournamentId,
  label = "Leave the wait list",
}: {
  tournamentId: string
  label?: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function leave() {
    setError(null)
    startTransition(async () => {
      const result = await leaveTournamentWaitlist({ tournamentId })
      if (!result.ok) return setError(result.error)
      toast.success("You left the wait list")
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <FormError message={error} />
      <Button variant="outline" className="w-full" onClick={leave} disabled={pending}>
        {pending ? <Spinner data-icon="inline-start" /> : null}
        {label}
      </Button>
    </div>
  )
}

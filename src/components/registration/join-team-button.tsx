"use client"

import type { Route } from "next"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { FormError } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { register } from "@/server/actions/registration"
import { defaultPayWith, manualMethodNames, PayWithChoice, type PayWith, type PayWithOptions } from "./pay-with"

export function JoinTeamButton({
  tournamentId,
  slug,
  inviteCode,
  label,
  feeCents,
  payWithOptions,
}: {
  tournamentId: string
  slug: string
  inviteCode: string
  label: string
  /** What joining costs (0 when it's free or the captain already paid). */
  feeCents: number
  /** How a paid spot can be paid. */
  payWithOptions: PayWithOptions
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [payWith, setPayWith] = useState<PayWith>(defaultPayWith(payWithOptions))
  const reserve = feeCents > 0 && payWith === "manual"

  function join() {
    setError(null)
    startTransition(async () => {
      const result = await register({
        tournamentId,
        request: { kind: "team_join", inviteCode },
        payWith: feeCents > 0 ? payWith : undefined,
      })
      if (!result.ok) return setError(result.error)
      if (result.data.status === "checkout") {
        window.location.assign(result.data.checkoutUrl)
        return
      }
      // Reserved: their registration page shows how to send the fee.
      if (result.data.status === "reserved") {
        router.push(`/me/tournaments/${slug}` as Route)
        return
      }
      router.push(`/tournaments/${slug}/register/success?registration=${result.data.registrationId}` as Route)
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <FormError message={error} />
      {feeCents > 0 ? <PayWithChoice options={payWithOptions} value={payWith} onChange={setPayWith} /> : null}
      <Button size="lg" className="w-full" onClick={join} disabled={pending}>
        {pending ? <Spinner data-icon="inline-start" /> : null}
        {label}
      </Button>
      {reserve ? (
        <p className="text-center text-xs text-pretty text-muted-foreground">
          We hold your spot while you send it by {manualMethodNames(payWithOptions.manual)}.
        </p>
      ) : null}
    </div>
  )
}

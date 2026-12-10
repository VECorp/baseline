"use client"

import type { Route } from "next"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { LuCircleX } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { Spinner } from "@/components/ui/spinner"
import { getPaymentStatus, type PaymentStatusResult } from "@/server/actions/registration"

const POLL_MS = 1500
const GIVE_UP_AFTER_MS = 90_000

/** Waits for the payment provider to confirm the payment (webhook), then refreshes the page. */
export function PaymentStatusPoller({ paymentId, slug }: { paymentId: string; slug: string }) {
  const router = useRouter()
  const [status, setStatus] = useState<PaymentStatusResult["status"] | "slow">("pending")

  useEffect(() => {
    let cancelled = false
    const started = Date.now()
    async function poll() {
      const result = await getPaymentStatus({ paymentId })
      if (cancelled) return
      if (result.ok && result.data.status === "confirmed") {
        router.refresh()
        return
      }
      if (result.ok && result.data.status !== "pending") {
        setStatus(result.data.status)
        return
      }
      if (Date.now() - started > GIVE_UP_AFTER_MS) {
        setStatus("slow")
        return
      }
      setTimeout(poll, POLL_MS)
    }
    void poll()
    return () => {
      cancelled = true
    }
  }, [paymentId, router])

  if (status === "pending") {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <Spinner className="size-6" />
        <p className="font-medium">Confirming your payment…</p>
        <p className="text-sm text-muted-foreground">This usually takes a few seconds.</p>
      </div>
    )
  }
  const messages = {
    refunded: [
      "You've been refunded",
      "Your payment came through after the tournament filled up or closed, so we refunded it in full.",
    ],
    expired: ["Your checkout expired", "No charge was made. You can start your registration again."],
    failed: ["Your payment didn't go through", "No charge was made. Please try again with another payment method."],
    slow: ["Still waiting on the payment", "It's taking longer than usual. We'll email you as soon as it's confirmed."],
    confirmed: ["", ""],
  } as const
  const [title, body] = messages[status]
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center">
      <LuCircleX className="size-8 text-muted-foreground" aria-hidden />
      <p className="font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{body}</p>
      <ButtonLink href={`/tournaments/${slug}` as Route} variant="outline" className="mt-2">
        Back to the tournament
      </ButtonLink>
    </div>
  )
}

import { eq } from "drizzle-orm"
import type { Metadata } from "next"
import { io } from "next/cache"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { LuLock } from "react-icons/lu"

import { MockCheckoutForm } from "@/components/payments/mock-checkout-form"
import { LogoMark, Wordmark } from "@/components/site/logo"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { db } from "@/lib/db"
import { payments, tournaments, user } from "@/lib/db/schema"
import { env, isProduction } from "@/lib/env"
import { formatMoney } from "@/lib/format"

export const metadata: Metadata = { title: "Test checkout", robots: { index: false } }

export default function MockCheckoutPage({ params }: PageProps<"/dev/checkout/[sessionId]">) {
  return (
    <div className="flex min-h-svh items-start justify-center bg-muted/40 px-4 py-10 sm:items-center">
      <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-3xl rounded-2xl" />}>
        <Checkout params={params} />
      </Suspense>
    </div>
  )
}

async function Checkout({ params }: { params: PageProps<"/dev/checkout/[sessionId]">["params"] }) {
  const { sessionId } = await params
  await io()
  if (isProduction || env.PAYMENTS_PROVIDER !== "mock") notFound()
  const [row] = await db
    .select({ payment: payments, tournament: tournaments.name, slug: tournaments.slug, email: user.email })
    .from(payments)
    .innerJoin(tournaments, eq(tournaments.id, payments.tournamentId))
    .innerJoin(user, eq(user.id, payments.payerUserId))
    .where(eq(payments.providerSessionId, sessionId))
    .limit(1)
  if (!row) notFound()
  const { payment } = row
  const open = payment.status === "pending" && (!payment.expiresAt || payment.expiresAt > new Date())

  return (
    <div className="grid w-full max-w-3xl overflow-hidden rounded-2xl border bg-card shadow-sm md:grid-cols-2">
      <section className="flex flex-col gap-6 border-b bg-muted/30 p-6 md:border-r md:border-b-0 md:p-8">
        <div className="flex items-center gap-2">
          <LogoMark className="size-7" />
          <Wordmark className="text-xl" />
          <Badge variant="outline" className="ml-auto">
            Test mode
          </Badge>
        </div>
        <div>
          <p className="text-sm text-muted-foreground">{row.tournament} entry</p>
          <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">{formatMoney(payment.amountCents)}</p>
        </div>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Entry fee × {payment.seats}</dt>
            <dd className="tabular-nums">{formatMoney(payment.amountCents)}</dd>
          </div>
          <div className="flex justify-between border-t pt-2 font-medium">
            <dt>Total due</dt>
            <dd className="tabular-nums">{formatMoney(payment.amountCents)}</dd>
          </div>
        </dl>
        <p className="mt-auto text-xs text-muted-foreground">
          This is a local stand-in for a real checkout, used in development. No real card is charged.
        </p>
      </section>
      <section className="p-6 md:p-8">
        {open ? (
          <MockCheckoutForm sessionId={sessionId} email={row.email} amount={formatMoney(payment.amountCents)} />
        ) : (
          <div className="flex h-full flex-col justify-center gap-2 text-center">
            <LuLock className="mx-auto size-6 text-muted-foreground" aria-hidden />
            <p className="font-medium">This checkout is no longer available</p>
            <p className="text-sm text-muted-foreground">
              {payment.status === "succeeded"
                ? "It's already been paid."
                : "It expired. Start your registration again."}
            </p>
          </div>
        )}
      </section>
    </div>
  )
}

"use client"

import type { Route } from "next"
import { useState, useTransition, type ReactNode } from "react"
import type { IconType } from "react-icons"
import { LuArrowUpRight, LuCircleAlert, LuCircleX, LuClock, LuHourglass } from "react-icons/lu"
import { toast } from "sonner"

import { ButtonLink } from "@/components/button-link"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { CopyValue } from "@/components/copy-value"
import { FormError } from "@/components/forms/form-status"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { formatMoney } from "@/lib/format"
import {
  ALL_MANUAL_METHODS,
  cashAppUrl,
  manualMethodsOf,
  MANUAL_METHODS,
  METHOD_LABEL,
  paypalMeUrl,
  venmoUrl,
  type ManualMethod,
  type ManualPaymentDetails,
} from "@/lib/payments/manual"
import { cn } from "@/lib/utils"
import { cancelReservation, contestPayment, markPaymentSent } from "@/server/actions/registration"

/**
 * Where an entry fee paid by hand (Zelle, Venmo, Cash App or PayPal) stands, for the player:
 * - reserved: the spot is held while they send it
 * - lapsed: the hold ran out before they said they'd sent it (the spot may still be free)
 * - sent: an admin is checking it arrived
 * - spot_gone: they sent it after the hold ran out and the spot was taken; it'll be sent back
 * - expired: the reservation was released before they said they'd sent it
 * - declined: an admin couldn't find it
 */
export type ManualPaymentState = "reserved" | "lapsed" | "sent" | "spot_gone" | "expired" | "declined"

export type ManualPaymentView = {
  id: string
  amountCents: number
  seats: number
  reference: string
  /** What to write in the memo or note: the tournament and the code, e.g. "Winter Open - BT-7K2P9X". */
  memo: string
  method: ManualMethod | null
  sentFrom: string | null
  /** Preformatted in the community's time zone. */
  holdUntil: string | null
  sentAt: string | null
  /** What the organizers said when they couldn't find it. */
  reviewNote: string | null
  /** What the player told the organizers when asking them to check again. */
  payerNote: string | null
  /** The organizers marked it not received before, and the player asked them to check again. */
  askedAgain: boolean
}

const HEADER: Record<ManualPaymentState, { icon: IconType; tone: string }> = {
  reserved: { icon: LuClock, tone: "text-amber-600 dark:text-amber-500" },
  lapsed: { icon: LuCircleAlert, tone: "text-amber-600 dark:text-amber-500" },
  sent: { icon: LuHourglass, tone: "text-muted-foreground" },
  spot_gone: { icon: LuCircleAlert, tone: "text-amber-600 dark:text-amber-500" },
  expired: { icon: LuCircleAlert, tone: "text-destructive-ink" },
  declined: { icon: LuCircleX, tone: "text-destructive-ink" },
}

export function ManualPaymentCard({
  state,
  payment,
  ways,
  defaultSentFrom,
  registerHref,
}: {
  state: ManualPaymentState
  payment: ManualPaymentView
  /** The ways to pay that are on right now. */
  ways: ManualPaymentDetails
  /** Prefills "the name on the account you paid from". */
  defaultSentFrom: string
  /** Where to register again, when the tournament still takes players. */
  registerHref: string | null
}) {
  const amount = `${formatMoney(payment.amountCents)}${payment.seats > 1 ? ` for ${payment.seats} spots` : ""}`
  const fee = formatMoney(payment.amountCents)
  const methodName = payment.method ? `${METHOD_LABEL[payment.method]} ` : ""
  const { icon: Icon, tone } = HEADER[state]
  const [showSentForm, setShowSentForm] = useState(false)

  const header: Record<ManualPaymentState, { title: string; description: ReactNode }> = {
    reserved: {
      title: `Pay ${amount} to finish registering`,
      description: `Your spot is held until ${payment.holdUntil}. Send the entry fee, then tell us below.`,
    },
    lapsed: {
      title: "Your hold ran out",
      description: `We held your spot until ${payment.holdUntil}. If you've sent the ${fee}, tell us below and you'll keep the spot if it's still open.`,
    },
    sent: {
      title: "Payment sent",
      description: `The organizers are checking${payment.askedAgain ? " again" : ""} for your ${fee} ${methodName}payment. You're registered once they confirm it, and we'll let you know.`,
    },
    spot_gone: {
      title: "Payment sent, but your spot was taken",
      description: `Your hold ran out before you told us you'd paid, and the spot went to someone else. Once the organizers find your ${fee} payment, they'll send it back.`,
    },
    expired: {
      title: "Your reservation was released",
      description: `We held your spot until ${payment.holdUntil}, but didn't hear that you'd sent the ${fee}.`,
    },
    declined: {
      title: "We couldn't find your payment",
      description: `The organizers couldn't find your ${fee} payment (code ${payment.reference}), so your spot was released. If you did send it, tell them and they'll check again.`,
    },
  }

  return (
    <Card className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <Icon className={cn("size-5 shrink-0", tone)} aria-hidden /> {header[state].title}
        </CardTitle>
        <CardDescription className="text-pretty">{header[state].description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {state === "reserved" || state === "lapsed" ? (
          <PaySteps payment={payment} ways={ways} fee={fee} defaultSentFrom={defaultSentFrom} />
        ) : null}

        {state === "sent" || state === "spot_gone" ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 rounded-lg bg-muted/50 p-3 text-sm">
            {payment.sentFrom ? (
              <>
                <dt className="text-muted-foreground">Sent from</dt>
                <dd className="font-medium">{payment.sentFrom}</dd>
              </>
            ) : null}
            <dt className="text-muted-foreground">Code</dt>
            <dd className="font-medium tabular-nums">{payment.reference}</dd>
            {payment.sentAt ? (
              <>
                <dt className="text-muted-foreground">{payment.askedAgain ? "Asked again" : "Sent"}</dt>
                <dd>{payment.sentAt}</dd>
              </>
            ) : null}
            {payment.payerNote ? (
              <>
                <dt className="text-muted-foreground">Your note</dt>
                <dd className="text-pretty">{payment.payerNote}</dd>
              </>
            ) : null}
          </dl>
        ) : null}

        {state === "declined" && payment.reviewNote ? (
          <blockquote className="rounded-lg border-l-2 bg-muted/50 px-3 py-2 text-sm text-pretty">
            <span className="block text-xs text-muted-foreground">From the organizers</span>
            {payment.reviewNote}
          </blockquote>
        ) : null}

        {state === "expired" || state === "declined" ? (
          showSentForm ? (
            <SentForm
              paymentId={payment.id}
              methods={methodsToReport(ways, payment.method)}
              defaultMethod={payment.method}
              defaultSentFrom={payment.sentFrom ?? defaultSentFrom}
              fee={fee}
              chooseMethod
              askAgain={state === "declined"}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {state === "declined" ? <Button onClick={() => setShowSentForm(true)}>I did send it</Button> : null}
              {registerHref ? (
                <ButtonLink href={registerHref as Route} variant={state === "declined" ? "outline" : "default"}>
                  Register again
                </ButtonLink>
              ) : null}
              {state === "expired" ? (
                <Button variant="link" className="px-2" onClick={() => setShowSentForm(true)}>
                  I already sent it
                </Button>
              ) : null}
            </div>
          )
        ) : null}

        {state === "reserved" ? (
          <ConfirmDialog
            trigger={
              <Button
                variant="link"
                size="sm"
                className="h-auto self-start px-0 text-muted-foreground hover:text-foreground"
              >
                Cancel my reservation
              </Button>
            }
            title="Give up your spot?"
            description="Your reserved spot opens up for someone else. You can register again later if there's still room."
            confirmLabel="Give up my spot"
            destructive
            successMessage="Reservation canceled"
            onConfirm={async () => {
              const result = await cancelReservation({ paymentId: payment.id })
              return result.ok ? { ok: true } : result
            }}
          />
        ) : null}
      </CardContent>
    </Card>
  )
}

/** How to send the fee with each way to pay that's on, then "I've sent it". */
function PaySteps({
  payment,
  ways,
  fee,
  defaultSentFrom,
}: {
  payment: ManualPaymentView
  ways: ManualPaymentDetails
  /** The amount to send, e.g. "$40". */
  fee: string
  defaultSentFrom: string
}) {
  const methods = manualMethodsOf(ways)
  const [method, setMethod] = useState<ManualMethod>(methods[0] ?? "zelle")
  if (!methods.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Paying by {ALL_MANUAL_METHODS} is turned off right now. Check back soon, or reply to your reservation email.
      </p>
    )
  }
  const steps = (m: ManualMethod) => (
    <ol className="flex flex-col gap-5">
      {m === "zelle" && ways.zelle ? (
        <Step n={1} title={`In your bank's app, send ${fee} with Zelle to`}>
          <CopyValue value={ways.zelle.recipient} label="Zelle email or phone" copiedMessage="Copied" />
          <p className="text-xs text-muted-foreground">
            Zelle shows it as <span className="font-medium text-foreground">{ways.zelle.name}</span>.
          </p>
        </Step>
      ) : null}
      {m === "venmo" && ways.venmo ? (
        <Step n={1} title={`Send ${fee} with Venmo to @${ways.venmo.handle}`}>
          <OpenApp href={venmoUrl(ways.venmo.handle, payment.amountCents, payment.memo)} label="Open Venmo" />
          <p className="text-xs text-muted-foreground">It opens Venmo with {fee} and the note below filled in.</p>
        </Step>
      ) : null}
      {m === "cashapp" && ways.cashapp ? (
        <Step n={1} title={`Send ${fee} with Cash App to $${ways.cashapp.handle}`}>
          <OpenApp href={cashAppUrl(ways.cashapp.handle, payment.amountCents)} label="Open Cash App" />
          <p className="text-xs text-muted-foreground">It opens Cash App with {fee} filled in.</p>
        </Step>
      ) : null}
      {m === "paypal" && ways.paypal ? (
        <Step n={1} title={`Send ${fee} with PayPal`}>
          <OpenApp href={paypalMeUrl(ways.paypal.handle, payment.amountCents)} label="Open PayPal" />
          <p className="text-xs text-muted-foreground">
            It opens paypal.me/{ways.paypal.handle} with {fee} filled in.
          </p>
        </Step>
      ) : null}
      <Step
        n={2}
        title={`Write this in the ${m === "zelle" ? "memo" : "note"}: the tournament and your code, so we can match your payment`}
      >
        <CopyValue value={payment.memo} label="Memo" copiedMessage="Memo copied" wrap />
      </Step>
      <Step n={3} title="Tell us you've sent it">
        <SentForm paymentId={payment.id} methods={[m]} defaultSentFrom={defaultSentFrom} fee={fee} />
      </Step>
    </ol>
  )

  if (methods.length === 1) return steps(methods[0])
  return (
    <Tabs value={method} onValueChange={(value) => setMethod(value as ManualMethod)} className="gap-4">
      <TabsList className="w-full sm:w-fit" aria-label="How you'll pay">
        {methods.map((m) => (
          <TabsTrigger key={m} value={m}>
            {METHOD_LABEL[m]}
          </TabsTrigger>
        ))}
      </TabsList>
      {methods.map((m) => (
        <TabsContent key={m} value={m}>
          {steps(m)}
        </TabsContent>
      ))}
    </Tabs>
  )
}

/** A button that opens the payment app (or its website) with the payment filled in. */
function OpenApp({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={cn(buttonVariants({ variant: "outline" }), "self-start")}
    >
      {label} <LuArrowUpRight data-icon="inline-end" aria-hidden />
    </a>
  )
}

function Step({ n, title, children }: { n: number; title: string; children?: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums"
        aria-hidden
      >
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <p className="text-sm font-medium text-pretty">{title}</p>
        {children}
      </div>
    </li>
  )
}

/** "I've sent it": the name on the account they paid from, so an admin can find the payment. */
function SentForm({
  paymentId,
  methods,
  defaultMethod = null,
  defaultSentFrom,
  fee,
  chooseMethod = false,
  askAgain = false,
}: {
  paymentId: string
  methods: ManualMethod[]
  defaultMethod?: ManualMethod | null
  defaultSentFrom: string
  fee: string
  /** Ask which way they paid (when it isn't already clear from the steps). */
  chooseMethod?: boolean
  /** The organizers marked it not received: ask them to check again, with a note. */
  askAgain?: boolean
}) {
  const [method, setMethod] = useState<ManualMethod>(
    defaultMethod && methods.includes(defaultMethod) ? defaultMethod : (methods[0] ?? "zelle")
  )
  const [sentFrom, setSentFrom] = useState(defaultSentFrom)
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const id = `sent-from-${paymentId}`

  function send() {
    setError(null)
    const name = sentFrom.trim()
    if (name.length < 2) {
      setNameError("Enter the name on the account you paid from")
      document.getElementById(id)?.focus()
      return
    }
    setNameError(null)
    startTransition(async () => {
      const result = askAgain
        ? await contestPayment({ paymentId, method, sentFrom: name, note: note.trim() || undefined })
        : await markPaymentSent({ paymentId, method, sentFrom: name })
      if (!result.ok) {
        setError(result.error)
        setNameError(result.fieldErrors?.sentFrom?.[0] ?? null)
        return
      }
      if (result.data.kind === "spot_gone") {
        toast.warning("Your spot was taken, but the organizers will check your payment")
      } else if (askAgain) toast.success("We've asked the organizers to check again.")
      else toast.success("Thanks! We'll let you know once it's confirmed.")
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <FormError message={error} />
      {chooseMethod && methods.length > 1 ? (
        <Tabs value={method} onValueChange={(value) => setMethod(value as ManualMethod)} className="gap-2">
          <p className="text-sm font-medium" aria-hidden>
            How you paid
          </p>
          <TabsList className="w-full sm:w-fit" aria-label="How you paid">
            {methods.map((m) => (
              <TabsTrigger key={m} value={m}>
                {METHOD_LABEL[m]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      ) : null}
      <Field data-invalid={Boolean(nameError)} className="max-w-sm">
        <FieldLabel htmlFor={id}>Name on your {METHOD_LABEL[method]} account</FieldLabel>
        <Input
          id={id}
          value={sentFrom}
          onChange={(e) => {
            setSentFrom(e.target.value)
            if (nameError && e.target.value.trim().length >= 2) setNameError(null)
          }}
          maxLength={80}
          autoComplete="name"
          aria-invalid={Boolean(nameError)}
        />
        <FieldDescription>So the organizers can find it. Change it if someone else paid for you.</FieldDescription>
        <FieldError>{nameError}</FieldError>
      </Field>
      {askAgain ? (
        <Field className="max-w-lg">
          <FieldLabel htmlFor={`note-${paymentId}`}>Note for the organizers (optional)</FieldLabel>
          <Textarea
            id={`note-${paymentId}`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder="e.g. I sent it Friday at 6 PM from my mom's account, Grace Brooks."
          />
          <FieldDescription>When and how you sent it helps them find it.</FieldDescription>
        </Field>
      ) : null}
      <Button size="lg" className="self-start" onClick={send} disabled={pending}>
        {pending ? <Spinner data-icon="inline-start" /> : null}
        {askAgain ? "Ask them to check again" : <>I&apos;ve sent {fee}</>}
      </Button>
    </div>
  )
}

/** Which ways to pay a player can say they used: the ones on now, or the one they picked before. */
function methodsToReport(ways: ManualPaymentDetails, used: ManualMethod | null): ManualMethod[] {
  const on = manualMethodsOf(ways)
  if (on.length) return used && !on.includes(used) ? [used, ...on] : on
  return used ? [used] : [...MANUAL_METHODS]
}

"use client"

import type { Route } from "next"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { ButtonLink } from "@/components/button-link"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ageBand, formatMiles } from "@/lib/geo/distance"
import { PLAY_TYPES, SLOTS, type PlayType, type Slot } from "@/lib/partners/options"
import { askToPlay } from "@/server/actions/partners"

export type PartnerCardData = {
  userId: string
  fullName: string
  handle: string
  photoUrl: string | null
  age: number
  level: string | null
  rating: string | null
  miles: number
  slots: Slot[]
  playTypes: PlayType[]
  note: string | null
  asked: boolean
}

/** A nearby player: who, how far, when and what they play, and a way to ask them. */
export function PartnerCard({ partner, signInHref }: { partner: PartnerCardData; signInHref: Route | null }) {
  const facts = [
    ageBand(partner.age),
    partner.level ? `NTRP ${partner.level}` : null,
    partner.rating ? `Rating ${partner.rating}` : null,
  ].filter(Boolean)
  return (
    <article className="flex h-full flex-col gap-3 rounded-lg border bg-card p-4 shadow-xs">
      <div className="flex items-start gap-3">
        <PlayerAvatar name={partner.fullName} photoUrl={partner.photoUrl} className="size-11" />
        <div className="min-w-0 flex-1">
          <Link
            href={`/players/${partner.handle}` as Route}
            className="block truncate font-medium underline-offset-4 hover:underline"
          >
            {partner.fullName}
          </Link>
          <p className="text-sm text-pretty text-muted-foreground tabular-nums">{facts.join(" · ")}</p>
        </div>
        <span className="shrink-0 text-sm font-medium tabular-nums">{formatMiles(partner.miles)}</span>
      </div>
      <dl className="grid gap-1 text-sm">
        <div className="flex gap-2">
          <dt className="w-12 shrink-0 text-muted-foreground">Plays</dt>
          <dd>{partner.playTypes.map((p) => PLAY_TYPES[p]).join(", ")}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-12 shrink-0 text-muted-foreground">When</dt>
          <dd>{partner.slots.map((s) => SLOTS[s]).join(", ")}</dd>
        </div>
      </dl>
      {partner.note ? <p className="text-sm text-pretty">{partner.note}</p> : null}
      <div className="mt-auto flex justify-end">
        {signInHref ? (
          <ButtonLink href={signInHref} variant="outline" className="h-11">
            Sign in to ask
          </ButtonLink>
        ) : partner.asked ? (
          <Button variant="outline" className="h-11" disabled>
            Asked
          </Button>
        ) : (
          <AskDialog partner={partner} />
        )}
      </div>
    </article>
  )
}

function AskDialog({ partner }: { partner: PartnerCardData }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [when, setWhen] = useState("")
  const [message, setMessage] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const first = partner.fullName.split(" ")[0]

  const submit = () =>
    startTransition(async () => {
      const result = await askToPlay({ toUserId: partner.userId, when, message })
      if (!result.ok) return setError(result.error)
      toast.success(`Asked ${first}. You'll hear back here and by email.`)
      setOpen(false)
      router.refresh()
    })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button className="h-11" />}>Ask to play</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ask {first} to play</DialogTitle>
          <DialogDescription>
            If {first} says yes, you&apos;ll both see each other&apos;s email and phone to set it up.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="ask-when">When (optional)</Label>
          <Input
            id="ask-when"
            value={when}
            maxLength={80}
            placeholder="Saturday morning"
            onChange={(e) => setWhen(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="ask-message">Message (optional)</Label>
          <Textarea
            id="ask-message"
            value={message}
            maxLength={300}
            placeholder="Up for a hit at the park courts?"
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button onClick={submit} disabled={pending}>
            {pending ? "Sending" : "Send request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

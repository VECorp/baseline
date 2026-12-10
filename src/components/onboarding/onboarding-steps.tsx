"use client"

import type { Route } from "next"
import { useRouter } from "next/navigation"
import type { ReactNode } from "react"
import { LuArrowRight } from "react-icons/lu"

import { BasicsForm } from "@/components/profile/basics-form"
import { CardForm } from "@/components/profile/card-form"
import { GameForm, type GameRatingProps } from "@/components/profile/game-form"
import { PhotoUploader } from "@/components/profile/photo-uploader"
import { Button } from "@/components/ui/button"
import type { PlayerCardData } from "@/lib/players/card"
import type { BasicsFormInput, GameProfileFormInput } from "@/lib/players/profile-input"
import { cn } from "@/lib/utils"

export const STEPS = ["Basics", "Photo", "Game", "Card"] as const

export function StepProgress({ step }: { step: number }) {
  return (
    <ol className="grid grid-cols-4 gap-2" aria-label="Progress">
      {STEPS.map((label, index) => {
        const number = index + 1
        return (
          <li key={label} className="flex flex-col gap-2" aria-current={number === step ? "step" : undefined}>
            <span className={cn("h-1.5 rounded-full bg-border transition-colors", number <= step && "bg-primary")} />
            <span className={cn("text-xs font-medium text-muted-foreground", number === step && "text-foreground")}>
              {number}. {label}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function StepShell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-5 shadow-xs sm:p-6">
      <h1 className="headline text-3xl leading-[0.95] sm:text-4xl">{title}</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">{description}</p>
      {children}
    </section>
  )
}

function useGoTo(next: string | null) {
  const router = useRouter()
  return (target: string) => {
    const withNext = next && target.startsWith("/onboarding") ? `${target}&next=${encodeURIComponent(next)}` : target
    router.push(withNext as Route)
    window.scrollTo({ top: 0 })
  }
}

export function BasicsStep({
  defaultValues,
  savedHandle,
  firstTime,
  next,
}: {
  defaultValues: BasicsFormInput
  savedHandle: string | null
  firstTime: boolean
  next: string | null
}) {
  const goTo = useGoTo(next)
  return (
    <StepShell
      title={firstTime ? "Welcome to Baseline! Let's build your profile" : "The basics"}
      description="Who you are and where to find you. Your age also shows on your player card."
    >
      <BasicsForm
        defaultValues={defaultValues}
        savedHandle={savedHandle}
        submitLabel="Continue"
        onSaved={() => goTo("/onboarding?step=2")}
      />
    </StepShell>
  )
}

export function PhotoStep({ photoUrl, name, next }: { photoUrl: string | null; name: string; next: string | null }) {
  const goTo = useGoTo(next)
  return (
    <StepShell title="Add your photo" description="Optional: skip it and add one anytime from your profile.">
      <PhotoUploader photoUrl={photoUrl} name={name} onUploaded={() => goTo("/onboarding?step=3")} />
      <div className="mt-6 flex justify-end border-t pt-5">
        {photoUrl ? (
          <Button size="lg" onClick={() => goTo("/onboarding?step=3")}>
            Continue <LuArrowRight data-icon="inline-end" aria-hidden />
          </Button>
        ) : (
          <Button size="lg" variant="ghost" onClick={() => goTo("/onboarding?step=3")}>
            Skip for now <LuArrowRight data-icon="inline-end" aria-hidden />
          </Button>
        )}
      </div>
    </StepShell>
  )
}

export function GameStep({
  next,
  ...props
}: {
  ratings: { id: string; label: string }[]
  hands: string[]
  defaultValues: GameProfileFormInput
  birthYear: number
  currentYear: number
  next: string | null
} & GameRatingProps) {
  const goTo = useGoTo(next)
  return (
    <StepShell
      title="Your tennis game"
      description="Your rating, hand, backhand and how long you've played help us seed brackets and balance doubles teams fairly."
    >
      <GameForm {...props} submitLabel="Continue" onSaved={() => goTo("/onboarding?step=4")} />
    </StepShell>
  )
}

export function CardStep({ card, next }: { card: PlayerCardData; next: string | null }) {
  const goTo = useGoTo(next)
  return (
    <StepShell
      title="Style your player card"
      description="Give yourself a nickname, add a short bio and pick a look. You can change it anytime."
    >
      <CardForm card={card} submitLabel="Finish" onSaved={() => goTo(next ?? "/me?welcome=1")} />
    </StepShell>
  )
}

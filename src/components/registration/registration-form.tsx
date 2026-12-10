"use client"

import type { Route } from "next"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { LuArrowRight, LuShuffle, LuUsers } from "react-icons/lu"

import { FormError } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { formatMoney } from "@/lib/format"
import { cn } from "@/lib/utils"
import { register } from "@/server/actions/registration"
import { defaultPayWith, manualMethodNames, PayWithChoice, type PayWith, type PayWithOptions } from "./pay-with"

type Mode = "solo" | "team_captain"

export function RegistrationForm({
  tournamentId,
  slug,
  feeCents,
  teamSize,
  allowSolo,
  allowTeams,
  payWithOptions,
}: {
  tournamentId: string
  slug: string
  feeCents: number
  teamSize: number
  allowSolo: boolean
  allowTeams: boolean
  /** How a paid entry can be paid. */
  payWithOptions: PayWithOptions
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [teamNameError, setTeamNameError] = useState<string | null>(null)
  const isTeamFormat = teamSize > 1
  const [mode, setMode] = useState<Mode>(isTeamFormat && allowTeams && !allowSolo ? "team_captain" : "solo")
  const [teamName, setTeamName] = useState("")
  const [coverTeam, setCoverTeam] = useState(false)
  const [acceptSoloFill, setAcceptSoloFill] = useState(true)
  const [payWith, setPayWith] = useState<PayWith>(defaultPayWith(payWithOptions))
  const seats = mode === "team_captain" && coverTeam ? teamSize : 1
  const total = feeCents * seats
  const reserve = feeCents > 0 && payWith === "manual"

  function submit() {
    setError(null)
    setTeamNameError(null)
    if (mode === "team_captain" && teamName.trim().length < 2) {
      setTeamNameError("Give your team a name")
      document.getElementById("team-name")?.focus()
      return
    }
    startTransition(async () => {
      const result = await register({
        tournamentId,
        request:
          mode === "solo"
            ? { kind: "solo" }
            : { kind: "team_captain", teamName: teamName.trim(), coverTeam, acceptSoloFill },
        payWith: feeCents > 0 ? payWith : undefined,
      })
      if (!result.ok) {
        setError(result.error)
        if (result.fieldErrors?.teamName?.[0]) setTeamNameError(result.fieldErrors.teamName[0])
        return
      }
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
    <FieldGroup className="gap-6">
      <FormError message={error} />
      {isTeamFormat ? (
        <RadioGroup value={mode} onValueChange={(v) => setMode(v as Mode)} className="grid gap-3 sm:grid-cols-2">
          {allowTeams ? (
            <FieldLabel htmlFor="mode-team">
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldTitle>
                    <LuUsers className="size-4" aria-hidden /> Create a team
                  </FieldTitle>
                  <FieldDescription>You&apos;re the captain. Invite your crew with a link.</FieldDescription>
                </FieldContent>
                <RadioGroupItem value="team_captain" id="mode-team" />
              </Field>
            </FieldLabel>
          ) : null}
          {allowSolo ? (
            <FieldLabel htmlFor="mode-solo">
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldTitle>
                    <LuShuffle className="size-4" aria-hidden /> Sign up solo
                  </FieldTitle>
                  <FieldDescription>We&apos;ll put you on a balanced team at the deadline.</FieldDescription>
                </FieldContent>
                <RadioGroupItem value="solo" id="mode-solo" />
              </Field>
            </FieldLabel>
          ) : null}
        </RadioGroup>
      ) : null}

      {mode === "team_captain" ? (
        <div className="flex flex-col gap-5 rounded-xl border p-4">
          <Field data-invalid={Boolean(teamNameError)}>
            <FieldLabel htmlFor="team-name">Team name</FieldLabel>
            <Input
              id="team-name"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              maxLength={30}
              placeholder="e.g. Baron Steals"
              aria-invalid={Boolean(teamNameError)}
            />
            <FieldError>{teamNameError}</FieldError>
          </Field>
          {feeCents > 0 ? (
            <Field>
              <FieldLabel>Who&apos;s paying?</FieldLabel>
              <RadioGroup
                value={coverTeam ? "team" : "me"}
                onValueChange={(v) => setCoverTeam(v === "team")}
                className="grid gap-2 sm:grid-cols-2"
                aria-label="Who's paying"
              >
                {[
                  {
                    value: "me",
                    title: "Just my spot",
                    detail: `${formatMoney(feeCents)} now. Teammates pay their own when they join.`,
                  },
                  {
                    value: "team",
                    title: "The whole team",
                    detail: `${formatMoney(feeCents * teamSize)} for all ${teamSize} spots. Teammates join free.`,
                  },
                ].map((option) => (
                  <FieldLabel key={option.value} htmlFor={`pay-${option.value}`}>
                    <Field orientation="horizontal">
                      <FieldContent>
                        <FieldTitle>{option.title}</FieldTitle>
                        <FieldDescription>{option.detail}</FieldDescription>
                      </FieldContent>
                      <RadioGroupItem value={option.value} id={`pay-${option.value}`} />
                    </Field>
                  </FieldLabel>
                ))}
              </RadioGroup>
            </Field>
          ) : null}
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="solo-fill">Fill open spots with solo players</FieldLabel>
              <FieldDescription>
                If your team isn&apos;t full at the deadline, we&apos;ll add balanced solo sign-ups.
              </FieldDescription>
            </FieldContent>
            <Switch id="solo-fill" checked={acceptSoloFill} onCheckedChange={setAcceptSoloFill} />
          </Field>
        </div>
      ) : null}

      {feeCents > 0 ? <PayWithChoice options={payWithOptions} value={payWith} onChange={setPayWith} /> : null}

      {/* A rule separates the total from the choices above it; a free 1v1 has none. */}
      <div
        className={cn(
          "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
          (isTeamFormat || feeCents > 0) && "border-t pt-5"
        )}
      >
        <p className="text-sm text-pretty text-muted-foreground">
          {feeCents > 0 ? (
            <>
              Total <span className="text-base font-semibold text-foreground tabular-nums">{formatMoney(total)}</span>
              {seats > 1 ? ` for ${seats} spots` : ""}.{" "}
              {reserve
                ? `We hold your spot while you send it by ${manualMethodNames(payWithOptions.manual)}.`
                : "Your spot is held while you pay."}
            </>
          ) : (
            "Free to enter."
          )}
        </p>
        <Button size="lg" onClick={submit} disabled={pending} className="shrink-0 sm:min-w-48">
          {pending ? <Spinner data-icon="inline-start" /> : null}
          {feeCents === 0 ? "Register" : reserve ? "Reserve my spot" : "Continue to payment"}
          {!pending ? <LuArrowRight data-icon="inline-end" aria-hidden /> : null}
        </Button>
      </div>
    </FieldGroup>
  )
}

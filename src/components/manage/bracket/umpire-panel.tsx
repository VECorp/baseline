"use client"

import type { Route } from "next"
import { useEffect, useState, useTransition } from "react"
import { LuClipboardPen, LuSearch, LuX } from "react-icons/lu"
import { toast } from "sonner"

import { ButtonLink } from "@/components/button-link"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import type { MatchView } from "@/lib/brackets/view-model"
import { assignUmpire, searchUmpires } from "@/server/actions/live-scores"

type Person = { userId: string; fullName: string; handle: string; photoUrl: string | null }

/** Who keeps a match's live score: pick an umpire, or leave it to the players. */
export function UmpirePanel({ match }: { match: MatchView }) {
  const [umpire, setUmpire] = useState(match.umpire)
  const [q, setQ] = useState("")
  const [results, setResults] = useState<Person[]>([])
  const [searching, startSearch] = useTransition()
  const [saving, startSave] = useTransition()

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) return
    const timer = window.setTimeout(
      () =>
        startSearch(async () => {
          const found = await searchUmpires({ matchId: match.id, q: term })
          if (found.ok) setResults(found.data)
        }),
      250
    )
    return () => window.clearTimeout(timer)
  }, [q, match.id])

  function choose(person: Person | null) {
    startSave(async () => {
      const result = await assignUmpire({ matchId: match.id, userId: person?.userId ?? null })
      if (!result.ok) return void toast.error(result.error)
      setUmpire(person ? { id: person.userId, name: person.fullName } : null)
      setQ("")
      setResults([])
      toast.success(person ? `${person.fullName} is umpiring ${match.label}` : "The players keep the score")
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg border px-3 py-2">
        <div className="min-w-0 text-sm">
          <p className="text-xs text-muted-foreground">Umpire</p>
          <p className="truncate font-medium">{umpire ? umpire.name : "None: the players keep the score"}</p>
        </div>
        {umpire ? (
          <Button variant="ghost" size="sm" onClick={() => choose(null)} disabled={saving}>
            <LuX aria-hidden /> Remove
          </Button>
        ) : null}
      </div>

      <Field>
        <FieldLabel htmlFor="umpire-search">{umpire ? "Change umpire" : "Assign an umpire"}</FieldLabel>
        <InputGroup>
          <InputGroupAddon>{searching ? <Spinner /> : <LuSearch aria-hidden />}</InputGroupAddon>
          <InputGroupInput
            id="umpire-search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              if (e.target.value.trim().length < 2) setResults([])
            }}
            placeholder="Name, handle or email"
            autoComplete="off"
          />
        </InputGroup>
        <FieldDescription>
          Anyone with an account. They score it from Keep score on their phone, and only they can.
        </FieldDescription>
      </Field>
      {results.length ? (
        <ul className="-mt-2 flex flex-col divide-y rounded-lg border">
          {results.map((person) => (
            <li key={person.userId}>
              <button
                type="button"
                onClick={() => choose(person)}
                disabled={saving}
                className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm outline-none hover:bg-muted/50 focus-visible:bg-muted"
              >
                <PlayerAvatar name={person.fullName} photoUrl={person.photoUrl} className="size-7" />
                <span className="min-w-0 flex-1 truncate font-medium">{person.fullName}</span>
                <span className="text-xs text-muted-foreground">@{person.handle}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : q.trim().length >= 2 && !searching ? (
        <p className="-mt-2 text-sm text-muted-foreground">Nobody found.</p>
      ) : null}

      {match.status === "ready" ? (
        <ButtonLink href={`/score/${match.id}` as Route} variant="outline" className="w-full">
          <LuClipboardPen aria-hidden /> Score it live yourself
        </ButtonLink>
      ) : null}
    </div>
  )
}

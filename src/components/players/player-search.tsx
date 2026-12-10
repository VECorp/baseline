"use client"

import { useEffect, useState, useTransition } from "react"
import { LuSearch } from "react-icons/lu"

import { PlayerAvatar } from "@/components/player/player-avatar"
import { Field, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { searchPlayers } from "@/server/actions/players"
import type { PlayerOption } from "@/server/queries/players"

/** Finds a player by name or handle among public profiles (no emails), for picking one. */
export function PlayerSearch({
  id,
  label,
  onSelect,
  autoFocus,
}: {
  id: string
  label: string
  onSelect: (player: PlayerOption) => void
  autoFocus?: boolean
}) {
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<{ q: string; players: PlayerOption[] } | null>(null)
  const [searching, startSearch] = useTransition()
  const q = query.trim()

  useEffect(() => {
    if (q.length < 2) return
    // Debounced; only the newest answer is shown.
    const timer = setTimeout(() => {
      startSearch(async () => {
        const result = await searchPlayers({ q })
        if (result.ok) setResults({ q, players: result.data })
      })
    }, 250)
    return () => clearTimeout(timer)
  }, [q])
  const players = results?.q === q ? results.players : []

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <InputGroup>
        <InputGroupAddon>{searching ? <Spinner /> : <LuSearch aria-hidden />}</InputGroupAddon>
        <InputGroupInput
          id={id}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name or handle"
          autoComplete="off"
          autoFocus={autoFocus}
        />
      </InputGroup>
      {q.length >= 2 ? (
        <ul className="mt-1 flex max-h-56 flex-col overflow-y-auto rounded-lg border" aria-label="Players found">
          {!players.length ? (
            <li className="p-3 text-sm text-muted-foreground">
              {searching || results?.q !== q ? "Searching…" : "No players found."}
            </li>
          ) : null}
          {players.map((p) => (
            <li key={p.handle}>
              <button
                type="button"
                onClick={() => {
                  onSelect(p)
                  setQuery("")
                }}
                className="flex w-full items-center gap-2.5 p-2 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
              >
                <PlayerAvatar name={p.fullName} photoUrl={p.photoUrl} className="size-7" />
                <span className="truncate text-sm">{p.fullName}</span>
                <span className="ml-auto truncate text-xs text-muted-foreground">@{p.handle}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Field>
  )
}

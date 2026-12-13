"use client"

import type { Route } from "next"
import { useRouter } from "next/navigation"
import { useRef, useState } from "react"

import { PlayerAvatar } from "@/components/player/player-avatar"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { searchPlayers } from "@/server/actions/players"
import type { PlayerOption } from "@/server/queries/players"

/** One player search box: suggestions to start, then results as the visitor types. */
function PlayerSearch({
  label,
  exclude,
  suggestions,
  value,
  onChange,
}: {
  label: string
  /** The handle already picked in the other box. */
  exclude?: string
  suggestions: PlayerOption[]
  value: PlayerOption | null
  onChange: (player: PlayerOption | null) => void
}) {
  const [items, setItems] = useState(suggestions)
  const [query, setQuery] = useState("")
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef(0)

  function search(text: string) {
    setQuery(text)
    clearTimeout(timer.current)
    const q = text.trim()
    if (!q) return setItems(suggestions)
    // Debounced; only the newest answer is shown.
    timer.current = setTimeout(async () => {
      const id = ++latest.current
      const result = await searchPlayers({ q, exclude })
      if (id === latest.current && result.ok) setItems(result.data)
    }, 200)
  }

  return (
    <Combobox
      items={items.filter((p) => p.handle !== exclude)}
      filter={null}
      value={value}
      itemToStringLabel={(p: PlayerOption) => p.fullName}
      isItemEqualToValue={(a: PlayerOption, b: PlayerOption) => a.handle === b.handle}
      onInputValueChange={search}
      onValueChange={onChange}
    >
      <ComboboxInput placeholder="Search a player" aria-label={label} className="w-full" />
      <ComboboxContent>
        <ComboboxEmpty>{query.trim() ? "No players found." : "Start typing a name."}</ComboboxEmpty>
        <ComboboxList>
          {(p: PlayerOption) => (
            <ComboboxItem key={p.handle} value={p}>
              <PlayerAvatar name={p.fullName} photoUrl={p.photoUrl} className="size-6" />
              <span className="truncate">{p.fullName}</span>
              <span className="truncate text-xs text-muted-foreground">@{p.handle}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

/** Where the picker goes: the matchup once both are picked, else the H2H page holding the one chosen. */
function destination(first: PlayerOption | null, second: PlayerOption | null): Route {
  if (first && second) return `/players/${first.handle}/vs/${second.handle}` as Route
  const params = new URLSearchParams()
  if (first) params.set("a", first.handle)
  if (second) params.set("b", second.handle)
  const query = params.toString()
  return (query ? `/head-to-head?${query}` : "/head-to-head") as Route
}

/**
 * The two player search boxes under the head-to-head header, one under each
 * player. Picking or swapping a player updates the page; with both picked it
 * opens their matchup.
 */
export function HeadToHeadPicker({
  suggestions,
  first = null,
  second = null,
}: {
  suggestions: PlayerOption[]
  first?: PlayerOption | null
  second?: PlayerOption | null
}) {
  const router = useRouter()
  const [picked, setPicked] = useState({ first, second })

  function pick(next: { first: PlayerOption | null; second: PlayerOption | null }) {
    setPicked(next)
    router.push(destination(next.first, next.second), { scroll: false })
  }

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-2 gap-3 sm:gap-10">
      <PlayerSearch
        label="First player"
        exclude={picked.second?.handle}
        suggestions={suggestions}
        value={picked.first}
        onChange={(player) => pick({ ...picked, first: player })}
      />
      <PlayerSearch
        label="Second player"
        exclude={picked.first?.handle}
        suggestions={suggestions}
        value={picked.second}
        onChange={(player) => pick({ ...picked, second: player })}
      />
    </div>
  )
}

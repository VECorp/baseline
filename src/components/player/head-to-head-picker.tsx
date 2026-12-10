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
      <ComboboxInput placeholder={label} aria-label={label} className="w-full" />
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

/** Pick two players, and open their head-to-head page as soon as both are chosen. */
export function HeadToHeadPicker({ suggestions }: { suggestions: PlayerOption[] }) {
  const router = useRouter()
  const [first, setFirst] = useState<PlayerOption | null>(null)
  const [second, setSecond] = useState<PlayerOption | null>(null)

  function pick(next: { first: PlayerOption | null; second: PlayerOption | null }) {
    setFirst(next.first)
    setSecond(next.second)
    if (next.first && next.second) router.push(`/players/${next.first.handle}/vs/${next.second.handle}` as Route)
  }

  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
      <PlayerSearch
        label="First player"
        exclude={second?.handle}
        suggestions={suggestions}
        value={first}
        onChange={(player) => pick({ first: player, second })}
      />
      <span className="text-center text-sm font-semibold text-muted-foreground uppercase">vs</span>
      <PlayerSearch
        label="Second player"
        exclude={first?.handle}
        suggestions={suggestions}
        value={second}
        onChange={(player) => pick({ first, second: player })}
      />
    </div>
  )
}

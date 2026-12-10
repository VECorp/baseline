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

/** Pick any other player to open their head-to-head record with this one. */
export function OpponentPicker({ handle, suggestions }: { handle: string; suggestions: PlayerOption[] }) {
  const router = useRouter()
  const [items, setItems] = useState(suggestions)
  const [query, setQuery] = useState("")
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef(0)

  function search(value: string) {
    setQuery(value)
    clearTimeout(timer.current)
    const q = value.trim()
    if (!q) return setItems(suggestions)
    // Debounced; only the newest answer is shown.
    timer.current = setTimeout(async () => {
      const id = ++latest.current
      const result = await searchPlayers({ q, exclude: handle })
      if (id === latest.current && result.ok) setItems(result.data)
    }, 200)
  }

  return (
    <Combobox
      items={items}
      filter={null}
      itemToStringLabel={(p: PlayerOption) => p.fullName}
      isItemEqualToValue={(a: PlayerOption, b: PlayerOption) => a.handle === b.handle}
      onInputValueChange={search}
      onValueChange={(p: PlayerOption | null) => {
        if (p) router.push(`/players/${handle}/vs/${p.handle}` as Route)
      }}
    >
      <ComboboxInput
        placeholder="Compare with another player..."
        aria-label="Compare with another player"
        className="w-full sm:max-w-sm"
      />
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

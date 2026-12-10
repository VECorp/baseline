"use client"

import { LuSearch } from "react-icons/lu"

import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { useUrlSearch } from "@/components/use-url-params"

const SORTS = [
  { value: "wins", label: "Most wins" },
  { value: "win_rate", label: "Best win %" },
  { value: "titles", label: "Most titles" },
  { value: "winnings", label: "Most winnings" },
  { value: "newest", label: "Newest" },
]

/** Search, filters and sort for the player directory, all kept in the URL. */
export function DirectoryFilters({ ranks, roles }: { ranks: { id: string; label: string }[]; roles: string[] }) {
  const search = useUrlSearch()
  const { params, update, pending } = search

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <InputGroup className="lg:max-w-xs">
        <InputGroupAddon>{pending ? <Spinner /> : <LuSearch aria-hidden />}</InputGroupAddon>
        <InputGroupInput
          value={search.value}
          onChange={(e) => search.onChange(e.target.value)}
          onBlur={search.onBlur}
          placeholder="Search by name"
          aria-label="Search players by name"
          type="search"
        />
      </InputGroup>
      <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
        <NativeSelect
          aria-label="Rating"
          value={params.get("rank") ?? ""}
          onChange={(e) => update({ rank: e.target.value || null })}
          className="w-full sm:w-auto"
        >
          <NativeSelectOption value="">Any rating</NativeSelectOption>
          {ranks.map((rank) => (
            <NativeSelectOption key={rank.id} value={rank.id}>
              {rank.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Plays"
          value={params.get("role") ?? ""}
          onChange={(e) => update({ role: e.target.value || null })}
          className="w-full sm:w-auto"
        >
          <NativeSelectOption value="">Any hand</NativeSelectOption>
          {roles.map((role) => (
            <NativeSelectOption key={role} value={role}>
              {role}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Sort by"
          value={params.get("sort") ?? "wins"}
          onChange={(e) => update({ sort: e.target.value === "wins" ? null : e.target.value })}
          className="col-span-2 w-full sm:w-auto"
        >
          {SORTS.map((s) => (
            <NativeSelectOption key={s.value} value={s.value}>
              {s.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    </div>
  )
}

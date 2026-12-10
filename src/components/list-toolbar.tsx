"use client"

import { LuSearch } from "react-icons/lu"

import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { useUrlSearch } from "@/components/use-url-params"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

/** Search box + filter tabs that keep their state in the URL (?q=&filter=). No `placeholder`: no search box. */
export function ListToolbar({
  placeholder,
  filters,
  defaultFilter,
}: {
  placeholder?: string
  filters?: { value: string; label: string }[]
  defaultFilter?: string
}) {
  const search = useUrlSearch()
  const { params, update, pending } = search

  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      {filters ? (
        <Tabs
          value={params.get("filter") ?? defaultFilter}
          onValueChange={(value) => update({ filter: value === defaultFilter ? null : String(value) })}
        >
          <TabsList>
            {filters.map((f) => (
              <TabsTrigger key={f.value} value={f.value}>
                {f.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      ) : null}
      {placeholder ? (
        <InputGroup className="sm:max-w-xs">
          <InputGroupAddon>{pending ? <Spinner /> : <LuSearch aria-hidden />}</InputGroupAddon>
          <InputGroupInput
            value={search.value}
            onChange={(e) => search.onChange(e.target.value)}
            onBlur={search.onBlur}
            placeholder={placeholder}
            aria-label={placeholder}
            type="search"
          />
        </InputGroup>
      ) : pending ? (
        <Spinner className="text-muted-foreground" />
      ) : null}
    </div>
  )
}

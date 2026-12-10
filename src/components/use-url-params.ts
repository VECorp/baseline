"use client"

import type { Route } from "next"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"

/**
 * Filter state kept in the URL. `update` sets or clears params (and resets
 * paging), replacing the history entry without scrolling.
 */
export function useUrlParams() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [pending, startTransition] = useTransition()

  function update(next: Record<string, string | null>) {
    const search = new URLSearchParams(params.toString())
    for (const [key, value] of Object.entries(next)) {
      if (value) search.set(key, value)
      else search.delete(key)
    }
    search.delete("page")
    const qs = search.toString()
    startTransition(() => router.replace((qs ? `${pathname}?${qs}` : pathname) as Route, { scroll: false }))
  }

  return { params, update, pending }
}

/**
 * A text box bound to one URL param: the URL updates once typing pauses, and
 * right away when the box loses focus, so a pending update can never fire
 * after the person has clicked a result and navigated somewhere else.
 */
export function useUrlSearch(key = "q", delay = 300) {
  const { params, update, pending } = useUrlParams()
  const [value, setValue] = useState(params.get(key) ?? "")
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const unsent = useRef<string | null>(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  function flush() {
    clearTimeout(timer.current)
    if (unsent.current === null) return
    const next = unsent.current.trim()
    unsent.current = null
    update({ [key]: next || null })
  }

  function onChange(next: string) {
    setValue(next)
    unsent.current = next
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, delay)
  }

  return { value, onChange, onBlur: flush, pending, params, update }
}

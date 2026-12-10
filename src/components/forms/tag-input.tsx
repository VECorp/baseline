"use client"

import { useState, type KeyboardEvent } from "react"
import { LuX } from "react-icons/lu"

import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"

/** Free-text tags: type and press Enter (or comma) to add, click × to remove. */
export function TagInput({
  id,
  value,
  onChange,
  placeholder = "Type and press Enter",
  max = 20,
}: {
  id?: string
  value: string[]
  onChange: (next: string[]) => void
  placeholder?: string
  max?: number
}) {
  const [draft, setDraft] = useState("")

  function add(raw: string) {
    const tag = raw.trim().replace(/,$/, "").trim()
    if (!tag || value.some((t) => t.toLowerCase() === tag.toLowerCase()) || value.length >= max) {
      setDraft("")
      return
    }
    onChange([...value, tag])
    setDraft("")
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault()
      add(draft)
    } else if (event.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1))
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {value.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((tag) => (
            <li key={tag}>
              <Badge variant="secondary" className="h-7 gap-1 pr-1 text-sm font-normal">
                {tag}
                <button
                  type="button"
                  onClick={() => onChange(value.filter((t) => t !== tag))}
                  className="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                  aria-label={`Remove ${tag}`}
                >
                  <LuX className="size-3.5" aria-hidden />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      <Input
        id={id}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => draft && add(draft)}
        placeholder={value.length >= max ? `Up to ${max}` : placeholder}
        disabled={value.length >= max}
      />
    </div>
  )
}

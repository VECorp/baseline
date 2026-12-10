import { Fragment } from "react"

import { cn } from "@/lib/utils"

// Web addresses in text people typed (e.g. "Discord: https://discord.gg/abc"),
// up to the first space. Trailing punctuation stays text.
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)\]}'’”]/gi

/** Splits text into plain runs and web addresses (www. ones get https://). */
export function splitLinks(text: string): ({ text: string } | { text: string; href: string })[] {
  const parts: ({ text: string } | { text: string; href: string })[] = []
  let last = 0
  for (const match of text.matchAll(URL_RE)) {
    const start = match.index
    if (start > last) parts.push({ text: text.slice(last, start) })
    const url = match[0]
    parts.push({ text: url, href: url.toLowerCase().startsWith("www.") ? `https://${url}` : url })
    last = start + url.length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}

/** Text that keeps its line breaks, with its web addresses as links that open in a new tab. */
export function LinkifiedText({ text, className }: { text: string; className?: string }) {
  return (
    <p className={cn("break-words whitespace-pre-line", className)}>
      {splitLinks(text).map((part, i) =>
        "href" in part ? (
          <a
            key={i}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            className="font-medium text-foreground underline underline-offset-4"
          >
            {part.text}
          </a>
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        )
      )}
    </p>
  )
}

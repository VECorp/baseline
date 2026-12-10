import { LuGlobe } from "react-icons/lu"

import { LinkifiedText } from "@/components/linkified-text"

/** How to join an online tournament, for players who are in. */
export function JoinDetails({ details }: { details: string }) {
  return (
    <section aria-labelledby="join-heading" className="rounded-lg border bg-muted/40 p-3 text-sm">
      <h3 id="join-heading" className="flex items-center gap-1.5 font-medium">
        <LuGlobe className="size-4 text-muted-foreground" aria-hidden /> How to join
      </h3>
      <LinkifiedText text={details} className="mt-1.5 text-muted-foreground" />
    </section>
  )
}

import { LuMapPin } from "react-icons/lu"

import { LinkifiedText } from "@/components/linkified-text"

/** Where and when to show up, for players who are in. */
export function JoinDetails({ details }: { details: string }) {
  return (
    <section aria-labelledby="join-heading" className="rounded-lg border bg-muted/40 p-3 text-sm">
      <h3 id="join-heading" className="flex items-center gap-1.5 font-medium">
        <LuMapPin className="size-4 text-muted-foreground" aria-hidden /> Where to play
      </h3>
      <LinkifiedText text={details} className="mt-1.5 text-muted-foreground" />
    </section>
  )
}

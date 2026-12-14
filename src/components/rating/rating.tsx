import { formatRating, tierRange, type Tier } from "@/lib/rating/tiers"
import { cn } from "@/lib/utils"

/** A tour level as a quiet outlined label: "Challenger". */
export function TierLabel({
  tier,
  withRange = false,
  className,
}: {
  tier: Tier
  withRange?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-full border px-2 text-xs font-medium whitespace-nowrap",
        className
      )}
    >
      {tier.name}
      {withRange ? <span className="ml-1 font-normal text-muted-foreground">· {tierRange(tier)}</span> : null}
    </span>
  )
}

/** A rating to two decimals, with "Provisional" when it rests on too few results. */
export function RatingValue({
  rating,
  provisional,
  className,
}: {
  rating: number
  provisional: boolean
  className?: string
}) {
  return (
    <span className={cn("inline-flex items-baseline gap-1.5", className)}>
      <span className="font-semibold tabular-nums">{formatRating(rating)}</span>
      {provisional ? <span className="text-xs font-normal text-muted-foreground">Provisional</span> : null}
    </span>
  )
}

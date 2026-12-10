import { cn } from "@/lib/utils"

/** A small W/L marker for a result row, in the same colors as the form guide. */
export function ResultMark({ won, className }: { won: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-md text-[0.68rem] font-bold",
        won ? "bg-emerald-400 text-emerald-950" : "bg-rose-400 text-rose-950",
        className
      )}
      aria-label={won ? "Won" : "Lost"}
    >
      {won ? "W" : "L"}
    </span>
  )
}

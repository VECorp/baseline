import { cn } from "@/lib/utils"

/** A small W/L marker for a result row, in the same colors as the form guide. */
export function ResultMark({ won, className }: { won: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-md text-[0.68rem] font-bold ring-1 ring-inset",
        won
          ? "bg-emerald-50 text-emerald-800 ring-emerald-700/20 dark:bg-emerald-400/10 dark:text-emerald-300"
          : "bg-rose-50 text-rose-800 ring-rose-700/20 dark:bg-rose-400/10 dark:text-rose-300",
        className
      )}
      aria-label={won ? "Won" : "Lost"}
    >
      {won ? "W" : "L"}
    </span>
  )
}

import { cn } from "@/lib/utils"

/**
 * Recent results as W/L pills, most recent first, like a league table's form
 * column. Reads as one phrase to screen readers.
 */
export function FormGuide({
  form,
  size = "sm",
  className,
}: {
  /** Most recent first; true = won. */
  form: boolean[]
  /** sm in cards, md on pages; responsive grows from sm to md on bigger screens. */
  size?: "sm" | "md" | "responsive"
  className?: string
}) {
  if (!form.length) return null
  const letters = form.map((won) => (won ? "W" : "L"))
  return (
    <span
      role="img"
      aria-label={`Last ${form.length === 1 ? "result" : `${form.length} results`}, most recent first: ${letters.join(" ")}`}
      className={cn(
        "flex items-center",
        size === "sm" ? "gap-1" : size === "md" ? "gap-1.5" : "gap-[3px] sm:gap-1.5",
        className
      )}
    >
      {letters.map((letter, index) => (
        <span
          key={index}
          className={cn(
            "flex items-center justify-center rounded-[0.3rem] font-bold",
            size === "sm"
              ? "size-[1.15rem] text-[0.6rem]"
              : size === "md"
                ? "size-7 text-xs"
                : "size-4 text-[0.55rem] sm:size-7 sm:text-xs",
            letter === "W"
              ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-700/20 ring-inset dark:bg-emerald-400/10 dark:text-emerald-300"
              : "bg-rose-50 text-rose-800 ring-1 ring-rose-700/20 ring-inset dark:bg-rose-400/10 dark:text-rose-300"
          )}
        >
          {letter}
        </span>
      ))}
    </span>
  )
}

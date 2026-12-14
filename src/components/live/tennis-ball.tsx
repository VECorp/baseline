import { cn } from "@/lib/utils"

/** The serving marker: a tennis ball with its seam. */
export function TennisBall({ className, label }: { className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={cn("size-2.5 shrink-0", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle cx="8" cy="8" r="7.25" className="fill-lime-400 stroke-lime-600 dark:stroke-lime-300" strokeWidth="1.5" />
      <path
        d="M3.2 2.9c2.1 1.7 2.1 8.5 0 10.2M12.8 2.9c-2.1 1.7-2.1 8.5 0 10.2"
        fill="none"
        className="stroke-white"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
    </svg>
  )
}

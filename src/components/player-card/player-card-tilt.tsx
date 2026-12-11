import type { ReactNode } from "react"

/** Cards used to tilt toward the pointer. They sit still now; this keeps the callers simple. */
export function PlayerCardTilt({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={className}>{children}</div>
}

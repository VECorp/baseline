import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export function CardGridSkeleton({
  count = 4,
  className,
  itemClassName = "h-28",
}: {
  count?: number
  className?: string
  itemClassName?: string
}) {
  return (
    <div className={cn("grid gap-3 md:grid-cols-2", className)} role="status" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className={cn("rounded-xl", itemClassName)} />
      ))}
    </div>
  )
}

export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border" role="status" aria-busy="true" aria-label="Loading">
      <div className="h-10 border-b bg-muted/40" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b px-3 py-3 last:border-b-0">
          <Skeleton className="size-9 rounded-full" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="h-3 w-56 max-w-full" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function FormSkeleton({ sections = 3 }: { sections?: number }) {
  return (
    <div className="flex flex-col gap-5" role="status" aria-busy="true" aria-label="Loading">
      {Array.from({ length: sections }, (_, i) => (
        <div key={i} className="flex flex-col gap-4 rounded-xl border p-5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-64 max-w-full" />
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function PlayerCardSkeleton({ className }: { className?: string }) {
  return <Skeleton className={cn("aspect-[5/7] w-full rounded-[1.25rem]", className)} />
}

export function HeaderSkeleton() {
  return (
    <div className="mb-6 flex flex-col gap-2" role="status" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-7 w-52" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>
  )
}

/** The admin portal and host workspace while their sidebar loads. */
export function SidebarShellSkeleton() {
  return (
    <div className="flex min-h-svh">
      <div className="hidden w-64 shrink-0 flex-col gap-3 border-r bg-sidebar p-3 md:flex">
        <Skeleton className="h-12" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-8" />
        ))}
      </div>
      <div className="flex-1">
        <div className="h-14 border-b" />
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-8 md:px-6">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-80" />
          <Skeleton className="h-64" />
        </div>
      </div>
    </div>
  )
}

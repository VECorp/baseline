import type { Route } from "next"
import { LuChevronLeft, LuChevronRight } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { Button } from "@/components/ui/button"

/** "Showing 26-50 of 112" with previous/next links that keep the other query params. */
export function ListPagination({
  page,
  pageSize,
  total,
  basePath,
  params,
}: {
  page: number
  pageSize: number
  total: number
  basePath: string
  params: Record<string, string | undefined>
}) {
  if (total <= pageSize) return null
  const pages = Math.ceil(total / pageSize)
  const href = (target: number) => {
    const search = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])))
    if (target > 1) search.set("page", String(target))
    else search.delete("page")
    const qs = search.toString()
    return (qs ? `${basePath}?${qs}` : basePath) as Route
  }
  const from = (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  return (
    <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
      <span className="tabular-nums">
        Showing {from}-{to} of {total}
      </span>
      <div className="flex gap-2">
        {page > 1 ? (
          <ButtonLink href={href(page - 1)} variant="outline" size="sm">
            <LuChevronLeft data-icon="inline-start" aria-hidden /> Previous
          </ButtonLink>
        ) : (
          <Button variant="outline" size="sm" disabled>
            <LuChevronLeft data-icon="inline-start" aria-hidden /> Previous
          </Button>
        )}
        {page < pages ? (
          <ButtonLink href={href(page + 1)} variant="outline" size="sm">
            Next <LuChevronRight data-icon="inline-end" aria-hidden />
          </ButtonLink>
        ) : (
          <Button variant="outline" size="sm" disabled>
            Next <LuChevronRight data-icon="inline-end" aria-hidden />
          </Button>
        )}
      </div>
    </div>
  )
}

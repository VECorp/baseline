"use client"

import { useOptimistic, useTransition } from "react"
import { LuStar } from "react-icons/lu"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { featureTournament } from "@/server/actions/tournaments"

/** Features a published tournament at the top of the home page's list, or takes it out. */
export function FeatureToggle({
  tournamentId,
  name,
  featured,
  className,
}: {
  tournamentId: string
  name: string
  featured: boolean
  className?: string
}) {
  const [pending, start] = useTransition()
  const [optimistic, setOptimistic] = useOptimistic(featured)

  function toggle() {
    start(async () => {
      setOptimistic(!optimistic)
      const result = await featureTournament({ tournamentId, featured: !optimistic })
      if (!result.ok) toast.error(result.error)
      else toast.success(result.data.featured ? `${name} is featured on the home page` : `${name} is off the home page`)
    })
  }

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={toggle}
      disabled={pending}
      aria-pressed={optimistic}
      aria-label={`Feature ${name} on the home page`}
      className={cn(optimistic ? "text-brand hover:text-brand" : "text-muted-foreground", className)}
    >
      <LuStar aria-hidden className={cn(optimistic && "fill-current")} />
    </Button>
  )
}

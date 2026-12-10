import type { VariantProps } from "class-variance-authority"
import Link, { type LinkProps } from "next/link"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** A Next.js link styled as a shadcn button. Generic like Link, so typed routes check dynamic hrefs. */
export function ButtonLink<RouteType>({
  className,
  variant,
  size,
  ...props
}: LinkProps<RouteType> & VariantProps<typeof buttonVariants>) {
  return <Link className={cn(buttonVariants({ variant, size }), className)} {...props} />
}

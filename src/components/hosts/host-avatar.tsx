import { initials } from "@/components/player/player-avatar"
import { LogoMark } from "@/components/site/logo"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"

const SIZE = {
  sm: { box: "size-8", text: "text-xs" },
  md: { box: "size-11", text: "text-sm" },
} as const

/**
 * A host's avatar: a rounded square (players are round), its initials until it
 * has one, and Baseline's own mark for the official host. Decorative, like a
 * player's: the host's name is always beside it.
 */
export function HostAvatar({
  host,
  size = "sm",
  className,
}: {
  host: { name: string; avatarUrl: string | null; official?: boolean }
  size?: keyof typeof SIZE
  className?: string
}) {
  if (host.official && !host.avatarUrl) return <LogoMark className={cn(SIZE[size].box, className)} />
  return (
    <Avatar aria-hidden className={cn(SIZE[size].box, "rounded-lg after:rounded-lg", className)}>
      {host.avatarUrl ? <AvatarImage src={host.avatarUrl} alt="" className="rounded-lg object-cover" /> : null}
      {/* Its own type, even inside a page title's display font. */}
      <AvatarFallback
        className={cn(
          "rounded-lg bg-brand/15 font-sans font-semibold tracking-normal text-foreground normal-case not-italic",
          SIZE[size].text
        )}
      >
        {initials(host.name)}
      </AvatarFallback>
    </Avatar>
  )
}

import type { ComponentProps, ReactNode } from "react"
import { LuCircleAlert, LuCircleCheck } from "react-icons/lu"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null
  return (
    <Alert variant="destructive">
      <LuCircleAlert aria-hidden />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

export function FormSuccess({ children }: { children: ReactNode }) {
  return (
    <Alert>
      <LuCircleCheck aria-hidden />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

/** Submit button that shows a spinner and disables itself while pending. */
export function SubmitButton({
  pending,
  children,
  pendingLabel,
  ...props
}: ComponentProps<typeof Button> & { pending: boolean; pendingLabel?: string }) {
  return (
    <Button type="submit" disabled={pending || props.disabled} {...props}>
      {pending ? <Spinner data-icon="inline-start" /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </Button>
  )
}

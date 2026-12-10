"use client"

import { useState, useTransition, type ReactElement, type ReactNode } from "react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

type Outcome = { ok: true } | { ok: false; error: string }

/**
 * A confirmation step for consequential actions. Runs `onConfirm`, keeps the
 * dialog open (with a spinner) while it's pending, and closes on success.
 */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel,
  destructive = false,
  confirmDisabled = false,
  successMessage,
  onConfirm,
  onOpenChange,
  children,
}: {
  trigger: ReactElement
  title: ReactNode
  description: ReactNode
  confirmLabel: string
  destructive?: boolean
  /** Holds the confirm button back, e.g. until a required reason is filled in. */
  confirmDisabled?: boolean
  successMessage?: string
  onConfirm: () => Promise<Outcome>
  /** E.g. to clear what was typed in `children` when it closes. */
  onOpenChange?: (open: boolean) => void
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  function confirm() {
    startTransition(async () => {
      const outcome = await onConfirm()
      if (!outcome.ok) {
        toast.error(outcome.error)
        return
      }
      if (successMessage) toast.success(successMessage)
      setOpen(false)
      onOpenChange?.(false)
    })
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        setOpen(next)
        onOpenChange?.(next)
      }}
    >
      <AlertDialogTrigger render={trigger} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={confirm}
            disabled={pending || confirmDisabled}
          >
            {pending ? <Spinner data-icon="inline-start" /> : null}
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

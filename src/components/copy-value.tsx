"use client"

import { LuCopy } from "react-icons/lu"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

/** A value to paste into another app (a Zelle email, a payment code), with a Copy button. */
export function CopyValue({
  value,
  label,
  copiedMessage,
  wrap = false,
  className,
}: {
  value: string
  /** What it is, for screen readers: "Zelle email", "Payment code". */
  label: string
  copiedMessage: string
  /** Longer values (a memo) wrap onto more lines instead of being cut off on a phone. */
  wrap?: boolean
  className?: string
}) {
  async function copy() {
    await navigator.clipboard.writeText(value)
    toast.success(copiedMessage)
  }
  const field = {
    value,
    readOnly: true,
    "aria-label": label,
    onFocus: (e: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => e.currentTarget.select(),
  }
  return (
    <InputGroup className={cn("max-w-sm", className)}>
      {wrap ? (
        <InputGroupTextarea
          {...field}
          rows={1}
          className="field-sizing-content min-h-0 font-medium break-words tabular-nums"
        />
      ) : (
        <InputGroupInput {...field} className="font-medium tabular-nums" />
      )}
      <InputGroupAddon align="inline-end">
        <InputGroupButton onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}>
          <LuCopy aria-hidden /> Copy
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}

/** A short value shown as text (a payment code), with a small button that copies it. */
export function CopyText({
  value,
  label,
  copiedMessage,
  className,
}: {
  value: string
  /** What it is, for screen readers: "Payment code". */
  label: string
  copiedMessage: string
  className?: string
}) {
  async function copy() {
    await navigator.clipboard.writeText(value)
    toast.success(copiedMessage)
  }
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      <span className="truncate">{value}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onClick={copy}
        aria-label={`Copy ${label.toLowerCase()} ${value}`}
        className="shrink-0 text-muted-foreground"
      >
        <LuCopy aria-hidden />
      </Button>
    </span>
  )
}

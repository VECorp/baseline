"use client"

import { LuCopy } from "react-icons/lu"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

/** A value to paste into another app (a Zelle email, a payment code), with a Copy button. */
export function CopyValue({
  value,
  label,
  copiedMessage,
  className,
}: {
  value: string
  /** What it is, for screen readers: "Zelle email", "Payment code". */
  label: string
  copiedMessage: string
  className?: string
}) {
  async function copy() {
    await navigator.clipboard.writeText(value)
    toast.success(copiedMessage)
  }
  return (
    <InputGroup className={cn("max-w-sm", className)}>
      <InputGroupInput
        value={value}
        readOnly
        aria-label={label}
        onFocus={(e) => e.currentTarget.select()}
        className="font-medium tabular-nums"
      />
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

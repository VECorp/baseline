"use client"

import { toast } from "sonner"

import { CardForm } from "@/components/profile/card-form"
import type { PlayerCardData } from "@/lib/players/card"

export function CardEditor({ card }: { card: PlayerCardData }) {
  return <CardForm card={card} onSaved={() => toast.success("Card saved")} />
}

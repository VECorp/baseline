"use client"

import {
  DndContext,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import { useId, useState } from "react"
import { LuEllipsisVertical, LuGripVertical, LuUserMinus } from "react-icons/lu"

import { PlayerAvatar } from "@/components/player/player-avatar"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import type { BracketEntryView, DivisionView } from "@/lib/brackets/view-model"
import { cn } from "@/lib/utils"

export type SlotEdit =
  { op: "swap"; a: string; b: string } | { op: "move"; entry: string; toSlot: number } | { op: "remove"; entry: string }

type Slot = { slot: number; entry: BracketEntryView | null; matchLabel: string }

/**
 * First-round seating: drag an entry onto another slot (or tap one, then
 * another) to swap them or move into an open slot.
 */
export function SlotEditor({
  division,
  editable,
  onEdit,
}: {
  division: DivisionView
  editable: boolean
  onEdit: (edit: SlotEdit) => void
}) {
  const [selected, setSelected] = useState<number | null>(null)
  // A stable id keeps dnd-kit's accessibility ids the same on the server and the client.
  const dndId = useId()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } })
  )
  const firstRound = division.rounds[0]?.matches ?? []
  const pairs: Slot[][] = firstRound.map((m) =>
    m.sides
      .filter((s) => s.slot !== null)
      .map((s) => ({
        slot: s.slot!,
        entry: s.entryId ? (division.entries[s.entryId] ?? null) : null,
        matchLabel: m.label,
      }))
  )
  const slotByNumber = new Map(pairs.flat().map((s) => [s.slot, s]))

  function act(from: number, to: number) {
    if (from === to) return
    const a = slotByNumber.get(from)
    const b = slotByNumber.get(to)
    if (!a?.entry) return
    if (b?.entry) onEdit({ op: "swap", a: a.entry.id, b: b.entry.id })
    else onEdit({ op: "move", entry: a.entry.id, toSlot: to })
  }

  function onTap(slot: Slot) {
    if (!editable) return
    if (selected === null) {
      if (slot.entry) setSelected(slot.slot)
      return
    }
    if (selected !== slot.slot) act(selected, slot.slot)
    setSelected(null)
  }

  function onDragEnd(event: DragEndEvent) {
    const from = Number(String(event.active.id).replace("drag-", ""))
    const to = event.over ? Number(String(event.over.id).replace("drop-", "")) : null
    if (to !== null) act(from, to)
    setSelected(null)
  }

  return (
    <DndContext id={dndId} sensors={sensors} onDragEnd={onDragEnd}>
      <p className="mb-3 text-sm text-muted-foreground">
        Drag an entry onto another to swap them, or tap one and then the other. Drop onto an open slot to move them
        there (their old opponent gets a bye). The number on the right is their seeding strength.
      </p>
      <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {pairs.map((pair, i) => (
          <li key={i} className="overflow-hidden rounded-lg border bg-card">
            <div className="border-b bg-muted/40 px-3 py-1 text-[0.7rem] text-muted-foreground">
              {pair[0]?.matchLabel === "Bye" ? "First-round bye" : pair[0]?.matchLabel}
            </div>
            <div className="divide-y">
              {pair.map((slot) => (
                <SlotRow
                  key={slot.slot}
                  slot={slot}
                  editable={editable}
                  selected={selected === slot.slot}
                  targetable={selected !== null && selected !== slot.slot}
                  onTap={() => onTap(slot)}
                  onRemove={() => slot.entry && onEdit({ op: "remove", entry: slot.entry.id })}
                />
              ))}
            </div>
          </li>
        ))}
      </ol>
    </DndContext>
  )
}

function SlotRow({
  slot,
  editable,
  selected,
  targetable,
  onTap,
  onRemove,
}: {
  slot: Slot
  editable: boolean
  selected: boolean
  targetable: boolean
  onTap: () => void
  onRemove: () => void
}) {
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: `drop-${slot.slot}`, disabled: !editable })
  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    transform,
    isDragging,
  } = useDraggable({ id: `drag-${slot.slot}`, disabled: !editable || !slot.entry })
  const entry = slot.entry
  const member = entry?.members[0]

  return (
    <div ref={setDropRef} className={cn("relative", isOver && "bg-primary/10")}>
      <div
        ref={setDragRef}
        style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
        className={cn(
          "flex h-11 items-center gap-2 bg-card px-2",
          isDragging && "relative z-10 rounded-md shadow-lg ring-1 ring-border",
          selected && "bg-primary/10 ring-2 ring-primary ring-inset",
          targetable && "cursor-pointer"
        )}
      >
        {editable && entry ? (
          <span
            {...attributes}
            {...listeners}
            className="cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
            aria-label={`Drag ${entry.name}`}
          >
            <LuGripVertical className="size-4" aria-hidden />
          </span>
        ) : (
          <span className="w-4" />
        )}
        <button
          type="button"
          onClick={onTap}
          disabled={!editable || (!entry && !targetable)}
          aria-pressed={entry ? selected : undefined}
          aria-label={
            entry
              ? selected
                ? `${entry.name}, selected`
                : targetable
                  ? `Swap with ${entry.name}`
                  : `Select ${entry.name}`
              : targetable
                ? "Move here"
                : "Open slot"
          }
          className="flex min-w-0 flex-1 items-center gap-2 rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default"
        >
          <span className="w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
            {entry?.seed ?? ""}
          </span>
          {entry ? (
            <>
              <PlayerAvatar
                name={member?.fullName ?? entry.name}
                photoUrl={member?.photoUrl ?? null}
                className="size-6 shrink-0"
              />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{entry.name}</span>
              {typeof entry.strength === "number" ? (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums" title="Seeding strength">
                  {Math.round(entry.strength)}
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-sm text-muted-foreground italic">{targetable ? "Move here" : "Open slot"}</span>
          )}
        </button>
        {editable && entry ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${entry.name}`} />}
            >
              <LuEllipsisVertical aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem variant="destructive" onClick={onRemove}>
                <LuUserMinus aria-hidden /> Remove from bracket
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </div>
  )
}

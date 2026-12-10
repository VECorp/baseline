type ModeOption = { id: string; active: boolean; formatIds: string[] }

/** The first active court surface played in this format, or "" when the format has none. */
export function defaultModeId(modes: readonly ModeOption[], formatId: string) {
  return modes.find((m) => m.active && m.formatIds.includes(formatId))?.id ?? ""
}

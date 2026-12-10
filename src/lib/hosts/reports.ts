// What players can report about a tournament, as admins and players read it.

export const REPORT_REASONS = ["didnt_happen", "host_no_show", "prize_not_delivered", "other"] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

export const REPORT_REASON_LABEL: Record<ReportReason, string> = {
  didnt_happen: "It didn't happen",
  host_no_show: "Host didn't show",
  prize_not_delivered: "Prize not delivered",
  other: "Other",
}

export type ReportStatus = "open" | "dismissed" | "upheld"

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  open: "Open",
  dismissed: "Dismissed",
  upheld: "Upheld",
}

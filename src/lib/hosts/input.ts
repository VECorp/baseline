// Validation for host pages and their teams, shared by the forms and the server.
import { z } from "zod"

import { slugify } from "@/lib/slug"

/**
 * Words a host can't take as its handle: pages the workspace (/manage/{handle})
 * already uses, and names that would pass for Baseline itself. A test checks
 * the workspace's own pages are all here.
 */
export const RESERVED_HOST_HANDLES: ReadonlySet<string> = new Set([
  "admin",
  "api",
  "edit",
  "help",
  "host",
  "hosts",
  "manage",
  "me",
  "moderator",
  "new",
  "baseline",
  "official",
  "settings",
  "staff",
  "support",
  "team",
])

export const HOST_HANDLE_MIN = 3
export const HOST_HANDLE_MAX = 30

/** Lowercase words joined by single hyphens, e.g. "riverside-tennis". */
const HOST_HANDLE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** A host's handle: its public page, /hosts/{handle}, and its workspace, /manage/{handle}. */
export const hostHandleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(HOST_HANDLE_MIN, `At least ${HOST_HANDLE_MIN} characters`)
  .max(HOST_HANDLE_MAX, `At most ${HOST_HANDLE_MAX} characters`)
  .regex(HOST_HANDLE_RE, "Letters, numbers and single hyphens only")
  .refine((handle) => !RESERVED_HOST_HANDLES.has(handle), "That handle is reserved")

/** A handle to start from, made from the host's name ("Riverside Tennis!" -> "riverside-tennis"). */
export function suggestHostHandle(name: string) {
  return slugify(name, HOST_HANDLE_MAX)
}

/** What owners can change on their host's page. */
export const hostPageSchema = z.object({
  name: z.string().trim().min(2, "Give your host a name").max(60, "At most 60 characters"),
  bio: z
    .string()
    .trim()
    .max(600, "At most 600 characters")
    .nullish()
    .transform((v) => v || null),
})

/** A new host page: its page, and the handle it keeps. */
export const newHostSchema = hostPageSchema.extend({ handle: hostHandleSchema })

export type HostPageInput = z.infer<typeof hostPageSchema>
export type NewHostInput = z.infer<typeof newHostSchema>
export type NewHostFormInput = z.input<typeof newHostSchema>

export const HOST_ROLES = ["owner", "cohost", "scorekeeper"] as const
export type HostRoleName = (typeof HOST_ROLES)[number]

export const ROLE_LABEL: Record<HostRoleName, string> = {
  owner: "Owner",
  cohost: "Co-host",
  scorekeeper: "Scorekeeper",
}

/** What each role can do, as the team page explains it. */
export const ROLE_DESCRIPTION: Record<HostRoleName, string> = {
  owner: "Runs tournaments, edits the host page and manages the team.",
  cohost: "Creates and runs tournaments: registrations, brackets, results and prizes.",
  scorekeeper: "Enters and corrects match results.",
}

/** With "a" or "an" in front, for sentences like "invited you as a co-host". */
export const ROLE_WITH_ARTICLE: Record<HostRoleName, string> = {
  owner: "an owner",
  cohost: "a co-host",
  scorekeeper: "a scorekeeper",
}

/** Players one host can invite to its tournaments in 24 hours. */
export const DAILY_INVITE_CAP = 50

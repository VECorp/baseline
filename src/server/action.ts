import "server-only"

import { unstable_rethrow } from "next/navigation"
import { z } from "zod"

import {
  authorizeHost,
  authorizeTournament,
  type Capability,
  type HostCapability,
  type ManagedHost,
  type ManagedTournament,
  type TournamentKey,
  type TournamentKeyField,
} from "./authz"
import { CONFIRM_EMAIL_FIRST, hasConfirmedEmail } from "./confirm-email"
import { ActionError, type FieldErrors } from "./errors"
import { getCurrentUser, type SessionUser } from "./session"

export { ActionError, type FieldErrors }

export type ActionResult<T = undefined> =
  { ok: true; data: T } | { ok: false; error: string; fieldErrors?: FieldErrors }

type Access = "public" | "user" | "verified" | "admin" | "superadmin"

type Handler<S extends z.ZodType, T, C = { user: SessionUser }> = (input: z.output<S>, ctx: C) => Promise<T>

/** Who may call an action, as declared by its wrapper (read by tests to check every action is covered). */
export type ActionSpec = { schema: z.ZodType } & (
  | { access: Access }
  | { access: "tournament"; key: TournamentKeyField; need: Capability }
  | { access: "host"; need: HostCapability }
)

const specs = new WeakMap<object, ActionSpec>()

/** How an exported server action was declared, or undefined if it wasn't made by a wrapper here. */
export function actionSpec(action: unknown): ActionSpec | undefined {
  return typeof action === "function" ? specs.get(action) : undefined
}

function declare<A extends object>(action: A, spec: ActionSpec) {
  specs.set(action, spec)
  return action
}

async function run<S extends z.ZodType, T>(
  access: Access,
  schema: S,
  rawInput: unknown,
  handler: Handler<S, T, { user: SessionUser | null }>
): Promise<ActionResult<T>> {
  try {
    const user = await getCurrentUser()
    if (access !== "public") {
      if (!user) return { ok: false, error: "Please sign in to continue." }
      if (access === "admin" && user.role !== "admin") return { ok: false, error: "Only admins can do that." }
      if (access === "superadmin" && !user.superAdmin) return { ok: false, error: "Only the super admin can do that." }
      if (access === "verified" && !hasConfirmedEmail(user)) {
        return { ok: false, error: CONFIRM_EMAIL_FIRST }
      }
    }

    const parsed = schema.safeParse(rawInput)
    if (!parsed.success) {
      return {
        ok: false,
        error: "Please fix the highlighted fields.",
        fieldErrors: z.flattenError(parsed.error as z.ZodError<Record<string, unknown>>).fieldErrors as FieldErrors,
      }
    }
    return { ok: true, data: await handler(parsed.data, { user }) }
  } catch (error) {
    // redirect(), notFound() and friends must propagate.
    unstable_rethrow(error)
    if (error instanceof ActionError) return { ok: false, error: error.message, fieldErrors: error.fieldErrors }
    console.error("[action] Unexpected error", error)
    return { ok: false, error: "Something went wrong on our end. Please try again." }
  }
}

/** A server action anyone may call, signed in or not (e.g. searching public profiles). */
export function publicAction<S extends z.ZodType, T>(schema: S, handler: Handler<S, T, { user: SessionUser | null }>) {
  return declare(async (input: z.input<S>): Promise<ActionResult<T>> => run("public", schema, input, handler), {
    access: "public",
    schema,
  })
}

// The access check guarantees a user for these, so handlers get a non-null one.
const signedIn =
  <S extends z.ZodType, T>(handler: Handler<S, T>): Handler<S, T, { user: SessionUser | null }> =>
  (input, { user }) =>
    handler(input, { user: user! })

/** A server action for any signed-in user. */
export function userAction<S extends z.ZodType, T>(schema: S, handler: Handler<S, T>) {
  return declare(async (input: z.input<S>): Promise<ActionResult<T>> => run("user", schema, input, signedIn(handler)), {
    access: "user",
    schema,
  })
}

/** A server action for signed-in users with a confirmed email (e.g. registering). */
export function verifiedAction<S extends z.ZodType, T>(schema: S, handler: Handler<S, T>) {
  return declare(
    async (input: z.input<S>): Promise<ActionResult<T>> => run("verified", schema, input, signedIn(handler)),
    { access: "verified", schema }
  )
}

/**
 * A server action only Baseline admins may call, for the platform itself
 * (users, games, settings). Anything on one tournament's data is a
 * tournamentAction, even when only admins may do it.
 */
export function adminAction<S extends z.ZodType, T>(schema: S, handler: Handler<S, T>) {
  return declare(
    async (input: z.input<S>): Promise<ActionResult<T>> => run("admin", schema, input, signedIn(handler)),
    { access: "admin", schema }
  )
}

/** A platform action only a super admin may call: deciding who's an admin. */
export function superAdminAction<S extends z.ZodType, T>(schema: S, handler: Handler<S, T>) {
  return declare(
    async (input: z.input<S>): Promise<ActionResult<T>> => run("superadmin", schema, input, signedIn(handler)),
    { access: "superadmin", schema }
  )
}

/**
 * A server action on one tournament's data. `key` names the input field that
 * says which tournament (any of its rows' IDs: a division, a match, a
 * payment...); before the handler runs, the caller must be an admin or a member
 * of the tournament's host whose role allows `need`. The handler gets the
 * tournament, and passes its ID to the services, which only write inside it.
 */
export function tournamentAction<S extends z.ZodType<Record<K, string>>, K extends TournamentKeyField, T>(
  schema: S,
  { key, need }: { key: K; need: Capability },
  handler: Handler<S, T, { user: SessionUser; tournament: ManagedTournament }>
) {
  return declare(
    async (input: z.input<S>): Promise<ActionResult<T>> =>
      run("user", schema, input, async (parsed, { user }) => {
        const tournament = await authorizeTournament(user!, { [key]: parsed[key] } as unknown as TournamentKey, need)
        return handler(parsed, { user: user!, tournament })
      }),
    { access: "tournament", key, need, schema }
  )
}

/** A server action on a host (its `hostId` input): admins, or members whose role allows `need`. */
export function hostAction<S extends z.ZodType<{ hostId: string }>, T>(
  schema: S,
  { need }: { need: HostCapability },
  handler: Handler<S, T, { user: SessionUser; host: ManagedHost }>
) {
  return declare(
    async (input: z.input<S>): Promise<ActionResult<T>> =>
      run("user", schema, input, async (parsed, { user }) => {
        const host = await authorizeHost(user!, { hostId: parsed.hostId }, need)
        return handler(parsed, { user: user!, host })
      }),
    { access: "host", need, schema }
  )
}

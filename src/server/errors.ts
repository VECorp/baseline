export type FieldErrors = Record<string, string[] | undefined>

/** Throw inside an action or service to return a friendly error to the form. */
export class ActionError extends Error {
  constructor(
    message: string,
    readonly fieldErrors?: FieldErrors
  ) {
    super(message)
    this.name = "ActionError"
  }
}

/**
 * What someone hears when a tournament's data doesn't exist and when it isn't
 * theirs to manage: the same words, so trying IDs reveals nothing.
 */
export const NOT_FOUND = "We couldn't find that. Refresh the page and try again."

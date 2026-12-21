import type { z } from "zod"

import type { ApiErrorCode } from "../shared/api"

// Errors the API means to send: thrown anywhere in a handler, turned into
// { error } JSON with the right status by app.onError (worker/index.ts).
export class HttpError extends Error {
  status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503
  // Seconds to wait before retrying (sent as Retry-After on a 429).
  retryAfter?: number
  // Tells the app how to react, besides showing the message.
  code?: ApiErrorCode
  constructor(
    status: HttpError["status"],
    message: string,
    retryAfter?: number
  ) {
    super(message)
    this.status = status
    this.retryAfter = retryAfter
  }
}

/** A risky admin action needs the password typed again first. */
export function reauthRequired() {
  const error = new HttpError(403, "Confirm your password to continue.")
  error.code = "reauth_required"
  return error
}

export type AppEnv = { Bindings: Env }

function badInput(error: z.ZodError): never {
  const issue = error.issues[0]
  const field = issue?.path.join(".")
  throw new HttpError(
    400,
    field
      ? `Check "${field}": ${issue.message}`
      : (issue?.message ?? "Check the request and try again.")
  )
}

/** Reads and validates a JSON body. Bad input is a 400 naming the field. */
export async function parseBody<T extends z.ZodType>(
  request: Request,
  schema: T
): Promise<z.infer<T>> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    throw new HttpError(400, "Send the form as JSON.")
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) badInput(parsed.error)
  return parsed.data
}

/** Validates query parameters. Bad input is a 400 naming the parameter. */
export function parseQuery<T extends z.ZodType>(
  query: Record<string, string>,
  schema: T
): z.infer<T> {
  const parsed = schema.safeParse(query)
  if (!parsed.success) badInput(parsed.error)
  return parsed.data
}

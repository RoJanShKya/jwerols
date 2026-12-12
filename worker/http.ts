import type { z } from "zod"

// Errors the API means to send: thrown anywhere in a handler, turned into
// { error } JSON with the right status by app.onError (worker/index.ts).
export class HttpError extends Error {
  status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503
  constructor(status: HttpError["status"], message: string) {
    super(message)
    this.status = status
  }
}

export type AppEnv = { Bindings: Env }

/** Validates query parameters. Bad input is a 400 naming the parameter. */
export function parseQuery<T extends z.ZodType>(
  query: Record<string, string>,
  schema: T
): z.infer<T> {
  const parsed = schema.safeParse(query)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const field = issue?.path.join(".")
    throw new HttpError(
      400,
      field
        ? `Check "${field}": ${issue.message}`
        : (issue?.message ?? "Check the request and try again.")
    )
  }
  return parsed.data
}

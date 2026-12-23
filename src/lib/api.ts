import type { ApiError, ApiErrorCode } from "@shared/api"

import { APP_NAME } from "@/lib/app"

// Typed calls to the Worker API (/api/*). Every response is JSON; errors
// come back as { error } with a non-2xx status and are thrown as ApiRequestError.

export class ApiRequestError extends Error {
  status: number
  // Seconds until a rate limit frees up (the Retry-After header), if sent.
  retryAfter: number | null
  // A machine-readable reason some errors carry ("reauth_required").
  code: ApiErrorCode | null
  constructor(
    message: string,
    status: number,
    retryAfter: number | null = null,
    code: ApiErrorCode | null = null
  ) {
    super(message)
    this.code = code
    this.name = "ApiRequestError"
    this.status = status
    this.retryAfter = retryAfter
  }
}

// Options for a single call. `signal` cancels it (a Cancel button on a slow call);
// a cancelled call rejects with the browser's AbortError, see isAbort().
export type RequestOptions = { signal?: AbortSignal }

export function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError"
}

const unauthorized = new Set<() => void>()

// Called when any API call (other than sign-in itself) answers 401.
export function onUnauthorized(listener: () => void) {
  unauthorized.add(listener)
  return () => {
    unauthorized.delete(listener)
  }
}

async function send<T>(
  method: string,
  path: string,
  body?: unknown,
  { signal }: RequestOptions = {}
): Promise<{ data: T; status: number }> {
  let response: Response
  try {
    response = await fetch(path, {
      method,
      signal,
      credentials: "same-origin",
      headers:
        body === undefined || body instanceof FormData
          ? { Accept: "application/json" }
          : { Accept: "application/json", "Content-Type": "application/json" },
      body:
        body === undefined
          ? undefined
          : body instanceof FormData
            ? body
            : JSON.stringify(body),
    })
  } catch (error) {
    if (isAbort(error)) throw error
    // fetch only rejects when the network is down, the request was blocked
    // or it was cancelled.
    throw new ApiRequestError(
      `Couldn't reach ${APP_NAME}. Check your connection and try again.`,
      0
    )
  }
  if (!response.ok) {
    let message = `Something went wrong (${response.status}). Try again.`
    let code: ApiErrorCode | null = null
    try {
      const data = (await response.json()) as Partial<ApiError>
      if (typeof data.error === "string" && data.error) message = data.error
      if (data.code === "reauth_required") code = data.code
    } catch {
      // Not JSON (a proxy error page, for example); keep the generic message.
    }
    // A session that ended while the app was open. Sign-in calls answer 401
    // for a wrong password, which isn't the same thing.
    if (response.status === 401 && !path.startsWith("/api/auth/")) {
      for (const listener of unauthorized) listener()
    }
    const wait = Number(response.headers.get("Retry-After"))
    throw new ApiRequestError(
      message,
      response.status,
      Number.isFinite(wait) && wait > 0 ? wait : null,
      code
    )
  }
  return { data: (await response.json()) as T, status: response.status }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options?: RequestOptions
): Promise<T> {
  return (await send<T>(method, path, body, options)).data
}

export const get = <T>(path: string) => request<T>("GET", path)
export const post = <T>(
  path: string,
  body?: unknown,
  options?: RequestOptions
) => request<T>("POST", path, body ?? {}, options)
// Like post, with the status too, for routes where 200 and 201 mean
// different things (created, or already there).
export const postWithStatus = <T>(path: string, body?: unknown) =>
  send<T>("POST", path, body ?? {})
export const put = <T>(path: string, body: unknown) =>
  request<T>("PUT", path, body)
export const patch = <T>(path: string, body: unknown) =>
  request<T>("PATCH", path, body)
export const del = <T = { ok: true }>(path: string) =>
  request<T>("DELETE", path)

// The message to show for anything thrown by the helpers above.
export function errorMessage(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : "Something went wrong. Try again."
}

export function isStatus(error: unknown, status: number) {
  return error instanceof ApiRequestError && error.status === status
}

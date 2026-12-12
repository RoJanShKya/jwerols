import type { AuthResponse, MeResponse } from "@shared/api"

import { post } from "@/lib/api"
import { setResource, useResource } from "@/lib/resource"

// Who is signed in. The answer comes from GET /api/auth/me (the cookie is
// HttpOnly, so the page can't read it itself) and is shared by every part of
// the page that asks.

const ME = "/api/auth/me"

export function useAuth() {
  const me = useResource<MeResponse>(ME)
  return {
    user: me.data?.user ?? null,
    // False only until the first answer. If it can't be reached the person is
    // treated as signed out (the sign-in page then shows the real error).
    ready: me.data !== undefined || me.error !== undefined,
  }
}

export async function signIn(email: string, password: string) {
  const { user } = await post<AuthResponse>("/api/auth/login", {
    email,
    password,
  })
  setResource<MeResponse>(ME, { user })
}

export async function signUp(name: string, email: string, password: string) {
  const { user } = await post<AuthResponse>("/api/auth/signup", {
    name,
    email,
    password,
  })
  setResource<MeResponse>(ME, { user })
}

export async function signOut() {
  await post("/api/auth/logout")
  setResource<MeResponse>(ME, { user: null })
}

// Where to go after signing in: the page the person came from, but only a
// path on this site (never another address).
export function safeNext(search: string) {
  const next = new URLSearchParams(search).get("next")
  // Only "/something": not "//other.site", "/\other.site" or a full address.
  if (!next || !/^\/(?![/\\])/.test(next)) return "/"
  try {
    const url = new URL(next, window.location.origin)
    // Resolving it must still land on this site, and not back on a sign-in
    // page (that would just show the form again).
    if (url.origin !== window.location.origin) return "/"
    if (url.pathname === "/login" || url.pathname === "/signup") return "/"
    return url.pathname + url.search + url.hash
  } catch {
    return "/"
  }
}

import {
  GOOGLE_ERRORS,
  type AuthResponse,
  type AuthUser,
  type MeResponse,
} from "@shared/api"

import { post } from "@/lib/api"
import {
  invalidate,
  resetResources,
  setResource,
  updateResource,
  useResource,
} from "@/lib/resource"

// Who is signed in. The answer comes from GET /api/auth/me (the cookie is
// HttpOnly, so the page can't read it itself) and is shared by every part of
// the page that asks.

const ME = "/api/auth/me"

// Every change of who is signed in starts from an empty cache, so nothing
// one person loaded (the admin list, say) shows for the next.
function setMe(user: AuthUser | null) {
  resetResources()
  setResource<MeResponse>(ME, { user })
}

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
  const { user, googleLinked } = await post<AuthResponse>("/api/auth/login", {
    email,
    password,
  })
  setMe(user)
  // True when this login also connected a Google account that was waiting.
  return googleLinked === true
}

// Shows the page as signed in as this person (after a demo sign-in).
export function applySignedIn(user: AuthUser) {
  setMe(user)
}

export async function signUp(name: string, email: string, password: string) {
  const { user } = await post<AuthResponse>("/api/auth/signup", {
    name,
    email,
    password,
  })
  setMe(user)
}

// After the person changes their name, so the menu and every page show it.
export function renameUser(name: string) {
  updateResource<MeResponse>(ME, (me) => ({
    user: me.user ? { ...me.user, name } : null,
  }))
}

export async function signOut() {
  await post("/api/auth/logout")
  setMe(null)
}

// Where to go after signing in: the page the person came from, but only a
// path on this site (never another address).
export function safeNext(search: string) {
  return sanitizeNext(new URLSearchParams(search).get("next"))
}

/** Where someone goes after signing in. An admin goes to the dashboard
 *  unless they were already heading to an admin page: the shop page a
 *  customer left (the "Log in" link remembers it) is not where an admin
 *  signing in wants to be. Everyone else goes to `next`. */
export function landingFor(user: AuthUser, next: string) {
  if (user.role !== "admin") return next
  return /^\/admin(?:[/?#]|$)/.test(next) ? next : "/admin"
}

// A same-site path, or "/" for anything else.
function sanitizeNext(next: string | null) {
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

// Why "Continue with Google" sent the person back here (/login?google=...,
// set by worker/routes/google.ts). Each one says what happened and what to
// do next; anything unknown shows nothing.
const GOOGLE_MESSAGES: Record<(typeof GOOGLE_ERRORS)[number], string> = {
  denied: "Google sign-in was cancelled. Try again, or use your email.",
  expired: "That Google sign-in took too long or was already used. Try again.",
  failed:
    "We couldn't sign you in with Google. Try again, or use your email and password.",
  unverified:
    "Google says that email address isn't verified, so we can't use it. Verify it with Google, or sign up with your email.",
  link: "That email already has an account. Log in with your password and we'll connect Google to it.",
  busy: "Too many attempts. Wait a few minutes and try again.",
  unavailable:
    "Google sign-in isn't available right now. Use your email and password.",
  disabled: "This account is turned off. Ask an admin to turn it back on.",
}

export function googleErrorMessage(search: string) {
  const code = new URLSearchParams(search).get("google")
  const known = GOOGLE_ERRORS.find((error) => error === code)
  return known ? GOOGLE_MESSAGES[known] : null
}

/** The query string without the Google error, for links to the other page. */
export function withoutGoogleError(search: string) {
  const params = new URLSearchParams(search)
  params.delete("google")
  const rest = params.toString()
  return rest ? `?${rest}` : ""
}

// The session ended on the server (it timed out, or an admin turned the
// account off): show the page as signed out.
export function sessionEnded() {
  setMe(null)
}

// Ask the server who is signed in again (after the password changed).
export function refreshMe() {
  invalidate(ME)
}

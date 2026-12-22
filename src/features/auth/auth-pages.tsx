import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react"

import { FormAlert, FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import { AUTH_LIMITS } from "@shared/api"
import { DemoSignIn } from "@/features/auth/demo-sign-in"
import { GoogleSignIn } from "@/features/auth/google-sign-in"
import { PROMISES } from "@/features/storefront/data"
import { PROMISE_ICONS } from "@/features/storefront/promise-icons"
import { ApiRequestError, errorMessage } from "@/lib/api"
import { APP_NAME } from "@/lib/app"
import {
  googleErrorMessage,
  landingFor,
  safeNext,
  signIn,
  signUp,
  useAuth,
  withoutGoogleError,
} from "@/lib/auth"
import { SWAP_IN, SWAP_MS, SWAP_OUT } from "@/lib/motion"
import { notify } from "@/lib/notify"
import {
  isPlainClick,
  navigate,
  onLinkClick,
  useDocumentTitle,
  useSearch,
} from "@/lib/route"
import { cn } from "@/lib/utils"

// Sign in and create an account (email and password). Both pages share one
// frame: a heading, a card with the form, and a link to the other page.

// The link to the other page. A plain click first plays the leaving
// animation (the form lifts, shrinks and blurs away), then goes to the other
// page, whose form arrives the same way. New-tab clicks and reduced motion
// go straight there.
function useSwap(href: string) {
  const [leaving, setLeaving] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!isPlainClick(event)) return
    event.preventDefault()
    if (leaving) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      navigate(href)
      return
    }
    setLeaving(true)
    timer.current = window.setTimeout(() => navigate(href), SWAP_MS)
  }
  return { leaving, onClick }
}

function AuthFrame({
  title,
  description,
  question,
  swap,
  children,
}: {
  title: string
  description: string
  // "New here?" followed by a link to the other page.
  question: string
  swap: { href: string; label: string }
  children: ReactNode
}) {
  const { leaving, onClick } = useSwap(swap.href)
  return (
    <div className="grid min-h-[calc(100svh-5.75rem)] lg:grid-cols-2">
      {/* The form comes first in the page (so the heading is read first),
          and sits on the right of the photo on wide screens. */}
      <div className="flex items-center justify-center bg-secondary/50 px-4 py-12 sm:px-6 sm:py-16 lg:order-last">
        <div
          // Nothing in the form can be used while it is on its way out.
          inert={leaving}
          className={cn("w-full max-w-md", leaving ? SWAP_OUT : SWAP_IN)}
        >
          <h1 className="text-3xl font-medium tracking-[-0.02em]">{title}</h1>
          <p className="mt-2 text-reading text-muted-foreground">
            {description}
          </p>
          <div className="mt-8 rounded-2xl border bg-card p-5 shadow-xs sm:p-7">
            {children}
          </div>
          <p className="mt-6 text-sm text-muted-foreground">
            {question}{" "}
            <a
              href={swap.href}
              onClick={onClick}
              className="rounded-sm text-foreground underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring"
            >
              {swap.label}
            </a>
          </p>
        </div>
      </div>

      <div className="relative isolate hidden overflow-hidden bg-scrim text-on-scrim lg:block">
        <img
          src="/media/hero-poster.jpg"
          alt=""
          className="absolute inset-0 -z-20 size-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-linear-to-t from-scrim via-scrim/75 to-scrim/30"
        />
        <div className="flex h-full flex-col justify-between p-10 xl:p-14">
          <a
            href="/"
            onClick={onLinkClick}
            className="w-fit rounded-md text-base font-medium tracking-[0.22em] outline-none focus-visible:ring-3 focus-visible:ring-ring"
          >
            {APP_NAME}
          </a>
          <div>
            <p className="max-w-sm text-3xl/[1.1] font-semibold tracking-[-0.02em] text-balance xl:text-4xl/[1.1]">
              Jewellery and accessories for everyday wear.
            </p>
            <ul className="mt-8 flex max-w-sm flex-col gap-4">
              {PROMISES.map(({ icon, title: promise, text }) => {
                const PromiseIcon = PROMISE_ICONS[icon]
                return (
                  <li key={promise} className="flex items-start gap-3">
                    <PromiseIcon
                      className="mt-0.5 size-5 shrink-0 text-on-scrim/80"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-medium">{promise}</p>
                      <p className="text-meta text-on-scrim/80">{text}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
// Someone who is already signed in has no use for these pages.
function useLeaveWhenSignedIn(next: string) {
  const { user } = useAuth()
  useEffect(() => {
    if (user) navigate(landingFor(user, next), { replace: true })
  }, [user, next])
  return user !== null
}

// After a submit with mistakes, keyboard and screen reader users land on the
// first field that needs fixing (the errors show once the page has updated).
function focusFirstInvalid(form: HTMLFormElement) {
  requestAnimationFrame(() =>
    form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  )
}

// The server's message, except that a "too many attempts" answer says how long
// is really left (the Retry-After header), not the full 15 minutes.
function failureMessage(error: unknown) {
  if (error instanceof ApiRequestError && error.status === 429) {
    const minutes = Math.max(1, Math.ceil((error.retryAfter ?? 900) / 60))
    return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`
  }
  return errorMessage(error)
}
// What went wrong with Google sign-in, if the server sent the person back
// with a reason in the address.
function GoogleResult({ search }: { search: string }) {
  const message = googleErrorMessage(search)
  return message ? <FormAlert className="mb-5">{message}</FormAlert> : null
}

const looksLikeEmail = (value: string) => /^\S+@\S+\.\S+$/.test(value.trim())

export function LoginPage() {
  useDocumentTitle("Log in")
  const search = useSearch()
  const next = safeNext(search)
  const leaving = useLeaveWhenSignedIn(next)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [attempted, setAttempted] = useState(false)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const emailError = !looksLikeEmail(email) ? "Enter your email address." : ""
  const passwordError = !password ? "Enter your password." : ""

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setAttempted(true)
    setFailure(null)
    if (emailError || passwordError) {
      focusFirstInvalid(event.currentTarget)
      return
    }
    setPending(true)
    try {
      const googleLinked = await signIn(email, password)
      notify(
        googleLinked ? "Google connected" : "Signed in",
        googleLinked
          ? { description: "Next time you can use Continue with Google." }
          : undefined
      )
    } catch (error) {
      setFailure(failureMessage(error))
    } finally {
      setPending(false)
    }
  }

  if (leaving) return null
  return (
    <AuthFrame
      title="Log in"
      description={`Welcome back to ${APP_NAME}.`}
      question="New here?"
      swap={{
        href: `/signup${withoutGoogleError(search)}`,
        label: "Create an account",
      }}
    >
      <GoogleResult search={search} />
      <GoogleSignIn next={next} />
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <FormField
          id="login-email"
          label="Email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={setEmail}
          error={attempted ? emailError : undefined}
        />
        <FormField
          id="login-password"
          label="Password"
          password
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          error={attempted ? passwordError : undefined}
        />
        {failure && <FormAlert>{failure}</FormAlert>}
        <Button
          type="submit"
          size="lg"
          className="h-11 w-full aria-disabled:opacity-60"
          aria-disabled={pending}
          aria-busy={pending}
        >
          {pending ? "Logging in…" : "Log in"}
        </Button>
      </form>
      <DemoSignIn next={next} />
    </AuthFrame>
  )
}

export function SignupPage() {
  useDocumentTitle("Create an account")
  const search = useSearch()
  const next = safeNext(search)
  const leaving = useLeaveWhenSignedIn(next)
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [attempted, setAttempted] = useState(false)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const nameError = !name.trim() ? "Enter your name." : ""
  const emailError = !looksLikeEmail(email)
    ? "Enter a valid email address."
    : ""
  const passwordError =
    password.length < AUTH_LIMITS.passwordMin
      ? `Use at least ${AUTH_LIMITS.passwordMin} characters.`
      : ""

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setAttempted(true)
    setFailure(null)
    if (nameError || emailError || passwordError) {
      focusFirstInvalid(event.currentTarget)
      return
    }
    setPending(true)
    try {
      await signUp(name, email, password)
      notify("Account created", { description: `Welcome to ${APP_NAME}.` })
    } catch (error) {
      setFailure(failureMessage(error))
    } finally {
      setPending(false)
    }
  }

  if (leaving) return null
  return (
    <AuthFrame
      title="Create an account"
      description={`Save your details for next time you order from ${APP_NAME}.`}
      question="Already have an account?"
      swap={{
        href: `/login${withoutGoogleError(search)}`,
        label: "Log in",
      }}
    >
      <GoogleResult search={search} />
      <GoogleSignIn next={next} />
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <FormField
          id="signup-name"
          label="Name"
          autoComplete="name"
          maxLength={AUTH_LIMITS.nameMax}
          value={name}
          onChange={setName}
          error={attempted ? nameError : undefined}
        />
        <FormField
          id="signup-email"
          label="Email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={setEmail}
          error={attempted ? emailError : undefined}
        />
        <FormField
          id="signup-password"
          label="Password"
          password
          autoComplete="new-password"
          hint={`At least ${AUTH_LIMITS.passwordMin} characters.`}
          value={password}
          onChange={setPassword}
          error={attempted ? passwordError : undefined}
        />
        {failure && <FormAlert>{failure}</FormAlert>}
        <Button
          type="submit"
          size="lg"
          className="h-11 w-full aria-disabled:opacity-60"
          aria-disabled={pending}
          aria-busy={pending}
        >
          {pending ? "Creating account…" : "Create account"}
        </Button>
      </form>
    </AuthFrame>
  )
}

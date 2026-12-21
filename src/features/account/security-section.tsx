import { useState, type FormEvent } from "react"

import { FormAlert, FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import { ApiRequestError, errorMessage, post } from "@/lib/api"
import { notify, notifyError } from "@/lib/notify"
import { AUTH_LIMITS, type AccountProfile } from "@shared/api"

// Change password (accounts that have one) and sign out of other devices.
export function SecuritySection({ profile }: { profile: AccountProfile }) {
  return (
    <>
      <section
        aria-labelledby="password-heading"
        className="rounded-xl border bg-card p-5 shadow-card sm:p-6"
      >
        <h2 id="password-heading" className="text-base font-medium">
          Password
        </h2>
        {profile.googleLinked ? (
          <p className="mt-3 text-sm text-muted-foreground">
            This account is connected to Google. Changing its password here
            isn&apos;t available yet; you can keep using Continue with Google.
          </p>
        ) : (
          <PasswordForm />
        )}
      </section>

      <section
        aria-labelledby="devices-heading"
        className="rounded-xl border bg-card p-5 shadow-card sm:p-6"
      >
        <h2 id="devices-heading" className="text-base font-medium">
          Signed-in devices
        </h2>
        <p className="mt-3 text-sm text-muted-foreground">
          Lost a phone or used a shared computer? Sign out everywhere else. You
          stay signed in here.
        </p>
        <EndOthers />
      </section>
    </>
  )
}

function PasswordForm() {
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [attempted, setAttempted] = useState(false)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const currentError = !current ? "Enter your current password." : ""
  const nextError =
    next.length < AUTH_LIMITS.passwordMin
      ? `Use at least ${AUTH_LIMITS.passwordMin} characters.`
      : next.length > AUTH_LIMITS.passwordMax
        ? `Use ${AUTH_LIMITS.passwordMax} characters or fewer.`
        : ""

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setAttempted(true)
    setFailure(null)
    if (currentError || nextError) {
      const form = event.currentTarget
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      )
      return
    }
    setPending(true)
    try {
      await post("/api/account/password", {
        currentPassword: current,
        newPassword: next,
      })
      setCurrent("")
      setNext("")
      setAttempted(false)
      notify("Password changed", {
        description: "Your other devices were signed out.",
      })
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 429) {
        const minutes = Math.max(1, Math.ceil((error.retryAfter ?? 900) / 60))
        setFailure(
          `Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`
        )
      } else {
        setFailure(errorMessage(error))
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-5">
      <FormField
        id="account-current-password"
        label="Current password"
        password
        autoComplete="current-password"
        value={current}
        onChange={setCurrent}
        error={attempted ? currentError : undefined}
      />
      <FormField
        id="account-new-password"
        label="New password"
        password
        autoComplete="new-password"
        value={next}
        onChange={setNext}
        hint={`At least ${AUTH_LIMITS.passwordMin} characters. Your other devices will be signed out.`}
        error={attempted ? nextError : undefined}
      />
      {failure && <FormAlert>{failure}</FormAlert>}
      <div className="flex sm:justify-end">
        <Button
          type="submit"
          size="lg"
          className="h-11 w-full aria-disabled:opacity-60 sm:h-10 sm:w-auto"
          aria-disabled={pending}
          aria-busy={pending}
        >
          {pending ? "Changing…" : "Change password"}
        </Button>
      </div>
    </form>
  )
}

function EndOthers() {
  const [pending, setPending] = useState(false)

  async function end() {
    if (pending) return
    setPending(true)
    try {
      const { ended } = await post<{ ended: number }>(
        "/api/account/sessions/end-others"
      )
      notify(
        ended === 0
          ? "No other devices were signed in"
          : ended === 1
            ? "Signed out of 1 other device"
            : `Signed out of ${ended} other devices`
      )
    } catch (error) {
      notifyError("Couldn't sign out other devices", error)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="mt-4 flex sm:justify-end">
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 w-full aria-disabled:opacity-60 sm:h-10 sm:w-auto"
        aria-disabled={pending}
        aria-busy={pending}
        onClick={() => void end()}
      >
        {pending ? "Signing out…" : "Sign out of other devices"}
      </Button>
    </div>
  )
}

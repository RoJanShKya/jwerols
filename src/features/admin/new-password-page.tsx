import { useEffect, useState, type FormEvent } from "react"
import { AUTH_LIMITS } from "@shared/api"

import { FormAlert, FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import { errorMessage, post } from "@/lib/api"
import { APP_NAME } from "@/lib/app"
import { applySignedIn, signOut, useAuth } from "@/lib/auth"
import { notify } from "@/lib/notify"
import { navigate, useDocumentTitle } from "@/lib/route"

// Shown to anyone signed in with a temporary password (an admin invite or
// reset). Nothing else works until they choose their own.
export function NewPasswordPage() {
  useDocumentTitle("Choose a new password")
  const { user, ready } = useAuth()
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!ready) return
    if (!user) navigate("/login", { replace: true })
    else if (!user.mustChangePassword) {
      navigate(user.role === "admin" ? "/admin" : "/", { replace: true })
    }
  }, [ready, user])

  const currentError =
    submitted && !current ? "Enter the temporary password." : undefined
  const nextError =
    submitted && next.length < AUTH_LIMITS.passwordMin
      ? `Use at least ${AUTH_LIMITS.passwordMin} characters.`
      : submitted && next === current
        ? "Choose a password that's different from the temporary one."
        : undefined

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    if (!current || next.length < AUTH_LIMITS.passwordMin || next === current)
      return
    setBusy(true)
    setError(null)
    try {
      await post("/api/auth/password", {
        currentPassword: current,
        newPassword: next,
      })
      if (user) applySignedIn({ ...user, mustChangePassword: false })
      notify("Password saved")
      navigate(user?.role === "admin" ? "/admin" : "/", { replace: true })
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <div className="space-y-1.5">
        <p className="text-sm font-medium">{APP_NAME}</p>
        <h1 className="text-xl font-medium tracking-[-0.01em]">
          Choose a new password
        </h1>
        <p className="text-sm text-muted-foreground">
          You signed in with a temporary password. Choose your own to continue.
        </p>
      </div>
      <form
        onSubmit={submit}
        noValidate
        className="space-y-4 rounded-xl border bg-card p-5 shadow-card"
      >
        <FormField
          id="current-password"
          label="Temporary password"
          password
          autoComplete="current-password"
          value={current}
          onChange={setCurrent}
          error={currentError}
        />
        <FormField
          id="new-password"
          label="New password"
          password
          autoComplete="new-password"
          value={next}
          onChange={setNext}
          error={nextError}
          hint={`At least ${AUTH_LIMITS.passwordMin} characters.`}
        />
        {error && <FormAlert>{error}</FormAlert>}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Saving…" : "Save password"}
        </Button>
      </form>
      <Button
        variant="ghost"
        className="self-center"
        onClick={() =>
          void signOut().then(
            () => navigate("/login"),
            () => undefined
          )
        }
      >
        Log out
      </Button>
    </div>
  )
}

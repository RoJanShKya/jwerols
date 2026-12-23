import { useState, type FormEvent } from "react"

import { FormAlert, FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import { patch, errorMessage } from "@/lib/api"
import { renameUser } from "@/lib/auth"
import { notify } from "@/lib/notify"
import { setResource } from "@/lib/resource"
import { useLeaveGuard } from "@/lib/route"
import { AUTH_LIMITS, type AccountProfile } from "@shared/api"

export const PROFILE_PATH = "/api/account/profile"

const joined = new Intl.DateTimeFormat("en-GB", { dateStyle: "long" })

// Name (editable), email (shown, not editable yet), when the account was made
// and whether Google is connected.
export function ProfileSection({ profile }: { profile: AccountProfile }) {
  // null until the person types, so the saved name shows meanwhile (and
  // follows a rename made elsewhere).
  const [draft, setDraft] = useState<string | null>(null)
  const [attempted, setAttempted] = useState(false)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const name = draft ?? profile.name
  const trimmed = name.trim()
  const dirty = trimmed !== profile.name
  const nameError = !trimmed
    ? "Enter your name."
    : trimmed.length > AUTH_LIMITS.nameMax
      ? `Use ${AUTH_LIMITS.nameMax} characters or fewer.`
      : ""
  useLeaveGuard(dirty, "You have unsaved changes. Leave without saving?")

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !dirty) return
    setAttempted(true)
    setFailure(null)
    if (nameError) {
      const form = event.currentTarget
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      )
      return
    }
    setPending(true)
    try {
      const saved = await patch<AccountProfile>(PROFILE_PATH, {
        name: trimmed,
      })
      setResource(PROFILE_PATH, saved)
      renameUser(saved.name)
      setDraft(null)
      setAttempted(false)
      notify("Name saved")
    } catch (error) {
      setFailure(errorMessage(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <section
        aria-labelledby="profile-heading"
        className="rounded-xl border bg-card p-5 shadow-card sm:p-6"
      >
        <h2 id="profile-heading" className="text-base font-medium">
          Profile
        </h2>
        <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-5">
          <FormField
            id="account-name"
            label="Name"
            autoComplete="name"
            maxLength={AUTH_LIMITS.nameMax + 20}
            value={name}
            onChange={setDraft}
            error={attempted ? nameError : undefined}
          />
          <FormField
            id="account-email"
            label="Email"
            type="email"
            readOnly
            value={profile.email}
            onChange={() => {}}
            hint="This is the email you log in with. It can't be changed here yet."
          />
          {failure && <FormAlert>{failure}</FormAlert>}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="h-11 sm:h-10"
              disabled={!dirty || pending}
              onClick={() => {
                setDraft(null)
                setAttempted(false)
                setFailure(null)
              }}
            >
              Discard
            </Button>
            <Button
              type="submit"
              size="lg"
              className="h-11 aria-disabled:opacity-60 sm:h-10"
              disabled={!dirty}
              aria-disabled={pending}
              aria-busy={pending}
            >
              {pending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </section>

      <section
        aria-labelledby="sign-in-heading"
        className="rounded-xl border bg-card p-5 shadow-card sm:p-6"
      >
        <h2 id="sign-in-heading" className="text-base font-medium">
          Your account
        </h2>
        <dl className="mt-4 flex flex-col divide-y text-sm">
          <Row label="Member since">
            <time dateTime={profile.createdAt}>
              {joined.format(new Date(profile.createdAt))}
            </time>
          </Row>
          <Row label="Google">
            {profile.googleLinked
              ? "Connected. You can use Continue with Google."
              : "Not connected."}
          </Row>
        </dl>
      </section>
    </div>
  )
}

function Row({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:gap-4">
      <dt className="text-muted-foreground sm:w-36 sm:shrink-0">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  )
}

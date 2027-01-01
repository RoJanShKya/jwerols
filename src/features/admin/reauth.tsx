import { useState, type FormEvent } from "react"

import { FormAlert, FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ApiRequestError, errorMessage, post } from "@/lib/api"
import { notifyError } from "@/lib/notify"

// Sign-in sessions that are older than 10 minutes need the password again
// for risky actions. The server says so; we ask, then repeat the action.
export function useReauth() {
  const [retry, setRetry] = useState<(() => Promise<void>) | null>(null)
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function perform(action: () => Promise<void>) {
    try {
      await action()
    } catch (caught) {
      if (
        caught instanceof ApiRequestError &&
        caught.code === "reauth_required"
      ) {
        setPassword("")
        setError(null)
        setRetry(() => () => perform(action))
      } else {
        throw caught
      }
    }
  }

  async function confirm(event: FormEvent) {
    event.preventDefault()
    if (!retry) return
    if (!password) {
      setError("Enter your password.")
      return
    }
    setBusy(true)
    setError(null)
    try {
      await post("/api/admin/reauth", { password })
    } catch (caught) {
      setError(errorMessage(caught))
      return
    } finally {
      setBusy(false)
    }
    const again = retry
    setRetry(null)
    try {
      await again()
    } catch (caught) {
      notifyError("That didn't work", caught)
    }
  }

  const dialog = (
    <Dialog
      open={retry !== null}
      onOpenChange={(open) => {
        if (!open) setRetry(null)
      }}
    >
      <DialogContent>
        <form onSubmit={confirm} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>Confirm your password</DialogTitle>
            <DialogDescription>
              This action needs your password again. You won&apos;t be asked
              again for 10 minutes.
            </DialogDescription>
          </DialogHeader>
          <FormField
            id="reauth-password"
            label="Your password"
            password
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
          />
          {error && <FormAlert>{error}</FormAlert>}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {busy ? "Checking…" : "Confirm"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
  return { perform, dialog }
}

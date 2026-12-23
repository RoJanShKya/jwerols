import { useEffect, useState, type FormEvent } from "react"
import {
  AUTH_LIMITS,
  TEMP_PASSWORD_HOURS,
  type AdminAccount,
  type AdminAccountResponse,
  type AdminListResponse,
  type TemporaryPasswordResponse,
} from "@shared/api"
import { MoreHorizontal, ShieldUser, UserPlus } from "lucide-react"

import { CopyButton } from "@/components/copy-button"
import { FormAlert, FormField } from "@/components/form-field"
import { ListCard, ListRow, Page } from "@/components/page"
import { EmptyState, ErrorState, ListSkeleton } from "@/components/states"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ApiRequestError, errorMessage, patch, post } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { notify, notifyError } from "@/lib/notify"
import {
  onInviteRequest,
  takeInviteRequest,
} from "@/features/admin/invite-request"
import { invalidate, useResource } from "@/lib/resource"

const LIST = "/api/admin/admins"

type Confirm = {
  kind: "reset" | "off" | "customer"
  admin: AdminAccount
}

type Issued = { admin: AdminAccount; password: string; invite: boolean }

function status(admin: AdminAccount) {
  if (admin.disabledAt) return { label: "Off", variant: "secondary" as const }
  if (admin.passwordPending) {
    const expired =
      admin.passwordExpiresAt !== null &&
      new Date(admin.passwordExpiresAt).getTime() < Date.now()
    return expired
      ? { label: "Invite expired", variant: "outline" as const }
      : { label: "Invite pending", variant: "outline" as const }
  }
  return { label: "Active", variant: "default" as const }
}

// Sign-in sessions that are older than 10 minutes need the password again
// for risky actions. The server says so; we ask, then repeat the action.
function useReauth() {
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

function InviteDialog({
  open,
  onClose,
  onIssued,
  perform,
}: {
  open: boolean
  onClose: () => void
  onIssued: (issued: Issued) => void
  perform: (action: () => Promise<void>) => Promise<void>
}) {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const nameError = submitted && !name.trim() ? "Enter a name." : undefined
  const emailError =
    submitted && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
      ? "Enter a valid email address."
      : undefined

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return
    setBusy(true)
    setError(null)
    try {
      await perform(async () => {
        const result = await post<TemporaryPasswordResponse>(LIST, {
          name: name.trim(),
          email: email.trim(),
        })
        invalidate(LIST)
        setName("")
        setEmail("")
        setSubmitted(false)
        onClose()
        onIssued({
          admin: result.admin,
          password: result.temporaryPassword,
          invite: true,
        })
      })
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>Invite an admin</DialogTitle>
            <DialogDescription>
              They get a temporary password to choose their own on first
              sign-in.
            </DialogDescription>
          </DialogHeader>
          <FormField
            id="invite-name"
            label="Name"
            autoComplete="off"
            maxLength={AUTH_LIMITS.nameMax}
            value={name}
            onChange={setName}
            error={nameError}
          />
          <FormField
            id="invite-email"
            label="Email"
            type="email"
            autoComplete="off"
            maxLength={AUTH_LIMITS.emailMax}
            value={email}
            onChange={setEmail}
            error={emailError}
          />
          {error && <FormAlert>{error}</FormAlert>}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {busy ? "Inviting…" : "Invite admin"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function IssuedDialog({
  issued,
  onClose,
}: {
  issued: Issued | null
  onClose: () => void
}) {
  return (
    // Only Done closes it: the password is shown once, so a stray click or
    // Escape must not lose it.
    <Dialog open={issued !== null}>
      <DialogContent showCloseButton={false}>
        {issued && (
          <>
            <DialogHeader>
              <DialogTitle>
                {issued.invite ? "Admin invited" : "New temporary password"}
              </DialogTitle>
              <DialogDescription>
                Send this password to {issued.admin.name} yourself. It&apos;s
                shown once and works for {TEMP_PASSWORD_HOURS} hours.
              </DialogDescription>
            </DialogHeader>
            <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted px-3.5 py-3">
              <code
                className="min-w-0 font-mono text-base tracking-wide break-all select-all"
                aria-label="Temporary password"
              >
                {issued.password}
              </code>
              <CopyButton
                text={() => issued.password}
                label="Copy"
                variant="outline"
              />
            </div>
            <p className="text-sm text-muted-foreground">
              Email: {issued.admin.email}
            </p>
            <DialogFooter>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

const CONFIRM_COPY: Record<
  Confirm["kind"],
  {
    title: string
    action: string
    destructive: boolean
    text: (a: AdminAccount) => string
  }
> = {
  reset: {
    title: "Reset password",
    action: "Reset password",
    destructive: false,
    text: (a) =>
      `${a.name} is signed out everywhere and gets a new temporary password that you hand over.`,
  },
  off: {
    title: "Turn off this admin",
    action: "Turn off",
    destructive: true,
    text: (a) =>
      `${a.name} is signed out and can't sign in until you turn them back on.`,
  },
  customer: {
    title: "Make this admin a customer",
    action: "Make customer",
    destructive: true,
    text: (a) =>
      `${a.name} loses admin access straight away. They keep their account as a customer.`,
  },
}

export function AdminsPage() {
  const { user } = useAuth()
  const list = useResource<AdminListResponse>(LIST)
  const { perform, dialog: reauthDialog } = useReauth()
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [issued, setIssued] = useState<Issued | null>(null)
  const [working, setWorking] = useState(false)
  const [inviting, setInviting] = useState(takeInviteRequest)
  useEffect(() => onInviteRequest(() => setInviting(takeInviteRequest())), [])
  const openInvite = () => setInviting(true)
  const closeInvite = () => setInviting(false)

  async function run(kind: Confirm["kind"] | "on", admin: AdminAccount) {
    setWorking(true)
    try {
      await perform(async () => {
        if (kind === "reset") {
          const result = await post<TemporaryPasswordResponse>(
            `/api/admin/users/${admin.id}/temporary-password`
          )
          setIssued({
            admin: result.admin,
            password: result.temporaryPassword,
            invite: false,
          })
        } else if (kind === "customer") {
          await patch<AdminAccountResponse>(
            `/api/admin/users/${admin.id}/role`,
            { role: "customer" }
          )
          notify(`${admin.name} is now a customer`)
        } else {
          await post<AdminAccountResponse>(
            `/api/admin/users/${admin.id}/${kind === "off" ? "deactivate" : "reactivate"}`
          )
          notify(
            kind === "off"
              ? `${admin.name} is turned off`
              : `${admin.name} is back on`
          )
        }
        invalidate(LIST)
      })
    } catch (caught) {
      notifyError("That didn't work", caught)
    } finally {
      setWorking(false)
    }
  }

  const admins = list.data?.admins
  const copy = confirm ? CONFIRM_COPY[confirm.kind] : null

  return (
    <Page
      title="Admins"
      count={admins?.length}
      actions={
        <Button onClick={openInvite}>
          <UserPlus aria-hidden="true" />
          Invite an admin
        </Button>
      }
    >
      {list.error && !admins ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : !admins ? (
        <ListSkeleton rows={3} />
      ) : admins.length === 0 ? (
        <EmptyState
          icon={ShieldUser}
          title="No admins yet"
          description="Invite the first one."
        />
      ) : (
        <ListCard label="Admins">
          {admins.map((admin) => {
            const mine = admin.id === user?.id
            const state = status(admin)
            return (
              <ListRow
                key={admin.id}
                title={admin.name}
                meta={[admin.email, mine ? "You" : null]}
                trailing={<Badge variant={state.variant}>{state.label}</Badge>}
                actions={
                  mine ? null : (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Actions for ${admin.name}`}
                            disabled={working}
                          >
                            <MoreHorizontal aria-hidden="true" />
                          </Button>
                        }
                      />
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem
                          onClick={() => setConfirm({ kind: "reset", admin })}
                        >
                          Reset password
                        </DropdownMenuItem>
                        {admin.disabledAt ? (
                          <DropdownMenuItem
                            onClick={() => void run("on", admin)}
                          >
                            Turn on
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem
                            onClick={() => setConfirm({ kind: "off", admin })}
                          >
                            Turn off
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() =>
                            setConfirm({ kind: "customer", admin })
                          }
                        >
                          Make customer
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )
                }
              />
            )
          })}
        </ListCard>
      )}

      <InviteDialog
        open={inviting}
        onClose={closeInvite}
        onIssued={setIssued}
        perform={perform}
      />
      <IssuedDialog issued={issued} onClose={() => setIssued(null)} />
      {reauthDialog}

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
      >
        <AlertDialogContent>
          {confirm && copy && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{copy.title}</AlertDialogTitle>
                <AlertDialogDescription>
                  {copy.text(confirm.admin)}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant={copy.destructive ? "destructive" : "default"}
                  onClick={() => {
                    const current = confirm
                    setConfirm(null)
                    void run(current.kind, current.admin)
                  }}
                >
                  {copy.action}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  )
}

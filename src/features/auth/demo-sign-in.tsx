import { useState } from "react"
import type { AuthResponse, ConfigResponse, Role } from "@shared/api"

import { Button } from "@/components/ui/button"
import { errorMessage, post } from "@/lib/api"
import { applySignedIn } from "@/lib/auth"
import { notify } from "@/lib/notify"
import { navigate } from "@/lib/route"
import { useResource } from "@/lib/resource"

// One button per role, only while the server says DEMO_MODE is on (local and
// the demo Worker). It is a separate block under the form, so the real
// sign-in stays the main thing on the page.
const DEMOS: { role: Role; label: string }[] = [
  { role: "admin", label: "Demo admin" },
  { role: "customer", label: "Demo customer" },
]

export function DemoSignIn({ next }: { next: string }) {
  const { data } = useResource<ConfigResponse>("/api/config")
  const [busy, setBusy] = useState<Role | null>(null)
  if (!data?.demoMode) return null

  async function start(role: Role) {
    setBusy(role)
    try {
      const { user } = await post<AuthResponse>("/api/auth/demo", { role })
      applySignedIn(user)
      navigate(next === "/" && user.role === "admin" ? "/admin" : next)
    } catch (error) {
      notify("Couldn't sign in", {
        type: "error",
        description: errorMessage(error),
      })
      setBusy(null)
    }
  }

  return (
    <div className="mt-6 flex flex-col gap-3 rounded-xl border border-dashed p-4">
      <p className="text-meta text-muted-foreground">
        Demo mode is on. Sign in without a password:
      </p>
      <div className="flex flex-wrap gap-2">
        {DEMOS.map(({ role, label }) => (
          <Button
            key={role}
            type="button"
            variant="outline"
            disabled={busy !== null}
            onClick={() => void start(role)}
          >
            {busy === role ? "Signing in…" : label}
          </Button>
        ))}
      </div>
    </div>
  )
}

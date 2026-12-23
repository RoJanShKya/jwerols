import { ShieldUser } from "lucide-react"

import { Page } from "@/components/page"
import { EmptyState } from "@/components/states"
import { buttonVariants } from "@/components/ui/button-variants"
import { useAuth } from "@/lib/auth"
import { onLinkClick } from "@/lib/route"

// The admin home. Orders, stock and sales arrive with their own sections
// (docs/design/admin-dashboard-roadmap.md); until then it says so plainly
// instead of showing numbers that aren't real.
export function TodayPage() {
  const { user } = useAuth()
  return (
    <Page title="Today">
      <EmptyState
        icon={ShieldUser}
        title={`Welcome, ${user?.name.split(" ")[0] ?? "admin"}`}
        description="Orders, stock and sales will show up here as those sections are added. For now you can manage who has admin access."
        action={
          <a
            href="/admin/admins"
            onClick={onLinkClick}
            className={buttonVariants({ variant: "default" })}
          >
            Manage admins
          </a>
        }
      />
    </Page>
  )
}

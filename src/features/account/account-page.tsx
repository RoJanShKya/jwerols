import { useEffect } from "react"

import { ErrorState } from "@/components/states"
import { Page } from "@/components/page"
import { Skeleton } from "@/components/ui/skeleton"
import {
  PROFILE_PATH,
  ProfileSection,
} from "@/features/account/profile-section"
import { SecuritySection } from "@/features/account/security-section"
import { useAuth } from "@/lib/auth"
import { navigate } from "@/lib/route"
import { useResource } from "@/lib/resource"
import type { AccountProfile } from "@shared/api"

// /account: the signed-in person's own page. Signed out, it sends them to
// log in and brings them back here afterwards.
export function AccountPage() {
  const { user, ready } = useAuth()
  const signedOut = ready && !user

  useEffect(() => {
    if (signedOut) {
      navigate(`/login?next=${encodeURIComponent("/account")}`, {
        replace: true,
      })
    }
  }, [signedOut])

  if (signedOut) return null
  return (
    <Page title="My account" width="narrow">
      {user ? <Profile /> : <ProfileSkeleton />}
    </Page>
  )
}

function Profile() {
  const profile = useResource<AccountProfile>(PROFILE_PATH)
  if (profile.error && !profile.data) {
    return (
      <ErrorState
        title="Couldn't load your account"
        error={profile.error}
        onRetry={profile.reload}
      />
    )
  }
  if (!profile.data) return <ProfileSkeleton />
  return (
    <div className="flex flex-col gap-5">
      <ProfileSection profile={profile.data} />
      <SecuritySection profile={profile.data} />
    </div>
  )
}

function ProfileSkeleton() {
  return (
    <div
      aria-busy="true"
      className="flex flex-col gap-5 rounded-xl border bg-card p-5 shadow-card sm:p-6"
    >
      <Skeleton className="h-5 w-24" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-4 w-48" />
    </div>
  )
}

import { ErrorState } from "@/components/states"
import { Skeleton } from "@/components/ui/skeleton"
import { AccountFrame } from "@/features/account/account-frame"
import {
  PROFILE_PATH,
  ProfileSection,
} from "@/features/account/profile-section"
import { SecuritySection } from "@/features/account/security-section"
import { useResource } from "@/lib/resource"
import type { AccountProfile } from "@shared/api"

// /account: the signed-in person's own profile and security settings.
export function AccountPage() {
  return (
    <AccountFrame current="profile" documentTitle="My account">
      <div className="max-w-2xl">
        <Profile />
      </div>
    </AccountFrame>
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

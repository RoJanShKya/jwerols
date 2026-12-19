import type { ProvidersResponse } from "@shared/api"

import { buttonVariants } from "@/components/ui/button-variants"
import { GoogleLogo } from "@/features/auth/google-logo"
import { useResource } from "@/lib/resource"
import { cn } from "@/lib/utils"

// "Continue with Google" and the "or" line under it. It is a plain link, not
// a fetch: the whole page goes to the server (/api/auth/google/start), which
// sends the person to Google and back. Nothing shows until the server says
// Google sign-in is switched on, so a site without Google set up has no
// dead button.
export function GoogleSignIn({ next }: { next: string }) {
  const { data } = useResource<ProvidersResponse>("/api/auth/providers")
  if (!data?.google) return null
  return (
    <div className="mb-5 flex flex-col gap-5">
      <a
        href={`/api/auth/google/start?next=${encodeURIComponent(next)}`}
        className={cn(
          buttonVariants({ variant: "outline", size: "lg" }),
          "h-11 w-full gap-3"
        )}
      >
        <GoogleLogo className="size-5" />
        Continue with Google
      </a>
      <p className="flex items-center gap-3 text-meta text-muted-foreground">
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
        or use your email
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
      </p>
    </div>
  )
}

import {
  Bot,
  Code,
  FileText,
  Palette,
  Server,
  type LucideIcon,
} from "lucide-react"
import type { HealthResponse } from "@shared/api"

import { Page, SectionLabel } from "@/components/page"
import { ErrorState } from "@/components/states"
import { Skeleton } from "@/components/ui/skeleton"
import { APP_NAME } from "@/lib/app"
import { useResource } from "@/lib/resource"

// The first screen after setup: what the project starter gave this app, the
// API's health read through useResource (loading, error and data states),
// and what to do next. An example page; replace it once real pages exist.
type Feature = { icon: LucideIcon; title: string; description: string }

const FEATURES: Feature[] = [
  {
    icon: Code,
    title: "Front end",
    description:
      "Vite, React 19 and TypeScript, styled with Tailwind CSS v4 and every shadcn/ui component, built on Base UI.",
  },
  {
    icon: Server,
    title: "API",
    description:
      "A Hono API on Cloudflare Workers with a tested /api/health. D1, R2, KV, Durable Objects and Claude are ready to turn on.",
  },
  {
    icon: Palette,
    title: "Design system",
    description:
      "Light and dark theme tokens, UI principles, UX laws and a review checklist in docs/DESIGN_SYSTEM.md.",
  },
  {
    icon: FileText,
    title: "Docs",
    description:
      "Product guide, roadmap, security, testing, deploy and launch guides in docs/, each with one job.",
  },
  {
    icon: Bot,
    title: "Agent team",
    description:
      "Ten Claude Code agents in .claude/agents/ that plan, design, build, review, test and deploy by the same rules.",
  },
]

const NEXT_STEPS = [
  "Fill in the placeholders with the owner (task M0-1 in docs/ROADMAP.md).",
  "Delete 00-START-HERE.md, SETUP.md and GITHUB_TEMPLATES.md from the repo.",
  "Describe the product in docs/GUIDE.md, then plan the first milestone with the project-manager agent.",
  "Replace this page with the app's real pages.",
]

export function WelcomePage() {
  return (
    <Page title="Welcome" width="narrow">
      <p className="text-reading text-foreground">
        {APP_NAME} was set up from the project starter: a production-ready base
        for a web app, with the docs and a team of Claude Code agents that
        already know its conventions.
      </p>

      <SectionLabel>What the starter set up</SectionLabel>
      <ul className="grid gap-3 sm:grid-cols-2">
        {FEATURES.map(({ icon: Icon, title, description }) => (
          <li key={title} className="rounded-xl border bg-card p-4 shadow-card">
            <Icon aria-hidden="true" className="size-4 text-primary-ink" />
            <h3 className="mt-2 text-sm font-medium">{title}</h3>
            <p className="mt-1 text-meta text-muted-foreground">
              {description}
            </p>
          </li>
        ))}
      </ul>

      <SectionLabel>Next steps</SectionLabel>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm marker:text-muted-foreground">
        {NEXT_STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>

      <SectionLabel>API</SectionLabel>
      <ApiHealth />
    </Page>
  )
}

function ApiHealth() {
  const { data, error, loading, reload } =
    useResource<HealthResponse>("/api/health")
  if (error) return <ErrorState error={error} onRetry={reload} />
  return (
    <div className="rounded-xl border bg-card p-5 shadow-card">
      {loading || !data ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <span className="sr-only">Loading…</span>
          <Skeleton className="h-3.5 w-1/3" />
          <Skeleton className="h-3 w-1/4" />
        </div>
      ) : (
        <div>
          <p className="text-sm font-medium" data-testid="api-status">
            API is up
          </p>
          <p className="text-meta text-muted-foreground">
            {data.environment} · answered at{" "}
            {new Date(data.time).toLocaleTimeString()}
          </p>
        </div>
      )}
    </div>
  )
}

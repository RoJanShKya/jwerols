## Summary

<!-- One or two sentences: what this PR does and why. Milestone and task IDs from docs/ROADMAP.md. -->

Milestone: M?  ·  Tasks: M?-?, M?-?

## Screenshots

<!-- A few JPEGs from qa-tester (quality 60, CSS scale). Never PNG. Phone and desktop, light and dark where the change is visual. Delete this section for backend-only PRs. -->

## What changed

<!-- One line per commit: git log main..HEAD --oneline -->

- 

## How to verify

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Then: <!-- the manual steps: pages to open, roles to sign in as, what you should see -->

## Migrations, secrets and config

<!-- New migrations (file names), new vars or secrets (names only; listed in docs/ENV_AND_SECRETS.md), wrangler.jsonc changes. Write "None" if none. -->

## Checklist

- [ ] Branch is `dksk/<type>/<name>`; one commit per task, each typechecks on its own
- [ ] `code-reviewer` passed; findings fixed
- [ ] UI: `ux-reviewer` and `qa-tester` passed at phone, tablet and desktop, light and dark, no console errors, zero axe violations
- [ ] Security checklist in `docs/SECURITY.md` §10 (if `worker/`, auth, files or AI changed)
- [ ] New settings in `.dev.vars.example` and `docs/ENV_AND_SECRETS.md`
- [ ] `docs/ROADMAP.md` updated; `docs/GUIDE.md` updated if behaviour changed
- [ ] No secrets, personal data or PNGs in the diff

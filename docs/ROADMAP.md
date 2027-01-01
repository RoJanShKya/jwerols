# {{PROJECT_NAME}} roadmap

The plan and the **only** place for status: what's done, what's running, what's next, what needs the owner, decisions, risks and the log. Update it after every task. How features work is in [`GUIDE.md`](./GUIDE.md).

Status key: ✅ Done · 🚧 In progress · ⏳ Todo · ➖ Skipped · ⏸️ Paused

## Dashboard

Last updated **2026-12-31**.

| | |
| --- | --- |
| **Now** | AD6-4 (activity log viewer and export) built on `dksk/feat/admin-audit-log`, not committed yet. AD2 is done and merged (PR #4). |
| **Next** | AD6-1 settings store (it also gives the Activity page its home under Settings); AD0-2 and AD0-3 before any AD3 order screens. AD3 and AD4 wait for checkout's order schema |
| **Waiting on the owner** | M0-1 placeholders: project name, summary, roles, brand colour and the live URL are still `{{…}}` in `CLAUDE.md`, `.claude/agents/*` and `docs/GUIDE.md` · Plan the checkout section (it unblocks AD3) · Second factor for admins (AD1-4b) · Before the next deploy: the R2 bucket and remote migrations 0006 to 0014 |
| **Released** | Deployed to Cloudflare once, with the catalogue and landing page (commit `99a0f2e`); the live URL isn't recorded. The admin dashboard and customer area are merged but not deployed. |

## Working rules

1. **One build task at a time**, top to bottom. The next starts only after the current one passes review and QA.
2. **Every build task ends with the automated checks** (`pnpm typecheck`, `lint`, `test`, `build`). **A big section ends with a review gate**: `code-reviewer`, then (UI) `ux-reviewer` and `qa-tester`, run once for the whole section: phone, tablet, desktop, light and dark, every role that sees it, and no console errors. Sections: landing page, catalogue and product pages, cart and checkout, customer area, admin dashboard. `project-manager` adds a "Review gate" row after the last task of each.
3. **One branch and one PR per milestone**, `dksk/<type>/<name>`, into `main`, with one commit per task.
4. **The owner approves** commits, pushes, PRs, remote migrations, secrets and deploys. Agents suggest the commands.
5. A task that needs design starts with `product-designer`, before any code.
6. New requests go to the end of the queue unless the owner says otherwise.
7. Quality first; cut wasted credits, not care. Never PNG: text checks first, then at most a few JPEGs (quality 60, CSS scale).

## Milestones

| Status | Milestone | Branch | Outcome |
| --- | --- | --- | --- |
| 🚧 | **M0** Set up and ship the skeleton | `dksk/chore/project-setup` | The starter is renamed, branded, checked, in CI and live. CI exists and one deploy happened; the placeholders and the recorded live URL are left |
| ➖ | **M1** {{FIRST_MILESTONE}} | `dksk/feat/{{name}}` | Template slot, not used. The first real features were built as the storefront and customer area below |
| ✅ | **Storefront** Landing, catalogue, product page, search, sign-in | `dksk/feat/catalogue` | Merged (PRs #1, #2); see "Built before it was queued" |
| 🚧 | **Customer area** Profile, security, wishlist, cart | `dksk/feat/user-dashboard` | Merged (PR #3). Checkout and orders are not planned yet |
| 🚧 | **AD0** Admin: decide and design | `dksk/docs/admin-dashboard-plan` | Research, flows and screens for Today, Orders and the product editor. Decisions done; research and screens (AD0-2, AD0-3) still open |
| ✅ | **AD1** Admin: foundation | `dksk/feat/admin-foundation` | An admin signs in to a role-gated admin shell; every change is audited. Merged through PR #3 |
| ✅ | **AD2** Admin: catalogue management | `dksk/feat/admin-catalogue`, then `dksk/feat/admin-catalogue-extras` (AD2-6) | Products, photos, categories and stock managed without a developer. AD2-1 to AD2-5 and AD2-7 merged through PR #3; AD2-6 on its own branch; AD2-8 deferred |
| ⏳ | **AD3** Admin: orders and fulfilment | `dksk/feat/admin-orders` | New order to courier in batches; COD, returns and warranty tracked (starts after the checkout section's order schema is merged) |
| ⏳ | **AD4** Admin: customers | `dksk/feat/admin-customers` | Find anyone fast, help with accounts, handle data requests |
| ⏳ | **AD5** Admin: today and reports | `dksk/feat/admin-today` | The needs-attention inbox and honest numbers |
| ⏳ | **AD6** Admin: content and settings | `dksk/feat/admin-settings` | Policy, delivery, payments and admins editable; audit log readable |
| ⏳ | **AD7** Admin: automation and extras | `dksk/feat/admin-automation` | Cron jobs, notifications, barcode scan, stock ledger; AI assist last |

## Queue

Top to bottom. Feature IDs (F) match [`GUIDE.md`](./GUIDE.md).

| # | Status | ID | Task | Owner | Depends on | Size | F |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | ⏳ | M0-1 | Fill in the placeholders and rename the project | project-manager, owner | none | S | |
| 2 | ⏳ | M0-2 | Set the brand colour and logo; check contrast and the shell in both themes | product-designer | M0-1 | S | F01 |
| 3 | ⏳ | M0-3 | Brief and user flow for the first real feature | product-designer | M0-1 | M | F03 |
| 4 | ✅ | M0-4 | CI on every PR: install, typecheck, lint, test, build (`.github/workflows/ci.yml`, plus `react-doctor.yml`) | devops | M0-1 | S | |
| 5 | 🚧 | M0-5 | First deploy and smoke test. Deployed once (`99a0f2e`); the live URL still has to go into `CLAUDE.md` and `GUIDE.md` | devops, then qa-tester | M0-2, M0-4, owner OK | S | F02 |
| 6 | ➖ | M1-1 | {{TASK}}. Not used, see the Storefront and Customer area milestones | {{AGENT}} | M0 | M | F03 |
| 7 | ✅ | AD0-1 | Owner answers the admin decisions D1 to D13 (done 2026-12-21) | owner, project-manager | none | S | F10 |
| 8 | ⏳ | AD0-2 | Research: admin inbox, bulk edit and order-flow patterns; Nepal courier and COD practice (`docs/RESEARCH.md`) | product-designer | AD0-1 | M | F10 |
| 9 | ⏳ | AD0-3 | Flows and low-fidelity screens: Today, Orders, product editor; notes in `DESIGN_SYSTEM.md` §22 | product-designer | AD0-2 | M | F10 |
| 10 | ✅ | AD1-1 | Migration 0006 (roles, audit log), `requireRole`, first-admin script, refusal tests | backend-developer | AD0-1 | M | F10 |
| 11 | ✅ | AD1-2 | Audit helper used inside write batches, with tests | backend-developer | AD1-1 | S | F10 |
| 12 | ✅ | AD1-3 | Admin invites, temporary passwords, promote or demote, last-admin guard | backend-developer | AD1-2 | M | F10 |
| 13 | ✅ | AD1-4 | Admin session hardening (12 hours, not extended), password re-check for risky admin actions (D12). Second factor and sign-in alerts split out, see follow-ups | backend-developer | AD1-3 | M | F10 |
| 14 | ✅ | AD1-5 | Admin shell: routes, role-gated `NAV`, breadcrumbs, ⌘K, lazy loaded; also the "choose a new password" screen an invited admin lands on (`mustChangePassword`), the admin list with invite, role, turn off and reset actions, and a copy button for the one-time temporary password | developer | AD0-3, AD1-1 | M | F10 |
| 15 | ✅ | AD1-6 | Demo accounts per role and seed, `DEMO_MODE` 404 test | backend-developer | AD1-3 | S | F10 |
| 16 | ✅ | AD1-7 | Mid-way review of AD1: `code-reviewer` and `security-review` (D13) | code-reviewer | AD1-6 | S | F10 |
| 17 | ✅ | AD2-1 | Product list API and screen: search, filters, sort, bulk select | backend-developer, developer | AD1 | M | F11 |
| 18 | ✅ | AD2-2 | Product editor API and screen, drafts, SEO preview, revision check | backend-developer, developer | AD2-1 | L | F11 |
| 19 | ✅ | AD2-3 | R2 bucket (owner OK), safe upload route, gallery with reorder, alt text, crop | backend-developer, developer | AD2-2 | L | F11 |
| 20 | ✅ | AD2-4 | Inline and bulk price and stock edit with preview and Undo; stock movements | backend-developer, developer | AD2-2 | M | F11 |
| 21 | ✅ | AD2-5 | Category tree editor | backend-developer, developer | AD2-1 | M | F11 |
| 22 | ✅ | AD2-6 | Duplicate, save and add another, last-category memory, catalogue health list (margin hints left out: no cost prices are stored) | developer | AD2-2 | S | F11 |
| 23 | ✅ | AD2-7 | CSV import (dry run first) and export | backend-developer, developer | AD2-4 | M | F11 |
| 24 | ⏳ | AD2-8 | Variants. **Deferred (D6, 2026-12-22):** only if more than a few products need them (migration, editor, storefront change) | backend-developer, developer | D6 | L | F11 |
| 25 | ⏳ | AD3-1 | Checkpoint: the checkout section's order schema is merged and agreed (D2). **Blocked:** no checkout tasks are queued yet; the owner decides when to plan checkout | project-manager | checkout section | S | F12 |
| 26 | ⏳ | AD3-2 | Order queue and detail, status flow, timeline, notes | backend-developer, developer | AD3-1 | L | F12 |
| 27 | ⏳ | AD3-3 | Atomic stock with orders (decrement on placement, restock on cancel), race tests | backend-developer | AD3-2 | M | F12 |
| 28 | ⏳ | AD3-4 | Batch confirm, pack, print slips and labels | developer | AD3-2 | M | F12 |
| 29 | ⏳ | AD3-5 | COD tracking and daily cash totals | backend-developer, developer | AD3-2 | M | F12 |
| 30 | ⏳ | AD3-6 | Message templates with click-to-send links | developer | AD3-2 | S | F12 |
| 31 | ⏳ | AD3-7 | Returns queue with policy rules; warranty claims | backend-developer, developer | AD3-3 | L | F12 |
| 32 | ⏳ | AD3-8 | Manual order entry; edit before shipping | backend-developer, developer | AD3-3 | M | F12 |
| 33 | ⏳ | AD3-9 | Mid-way review of AD3: money, stock, permissions (D13) | code-reviewer | AD3-8 | S | F12 |
| 34 | ⏳ | AD4-1 | Customer directory, profile, notes, tags | backend-developer, developer | AD3-2 | M | F13 |
| 35 | ⏳ | AD4-2 | Account help; block with reason and order-time warning | backend-developer, developer | AD4-1 | M | F13 |
| 36 | ⏳ | AD4-3 | Data requests: export and delete or anonymise | backend-developer | AD4-1 | M | F13 |
| 37 | ⏳ | AD5-1 | Today inbox and strip | backend-developer, developer | AD2, AD3 | L | F14 |
| 38 | ⏳ | AD5-2 | Sales and product reports (Recharts, table alternatives; load `ui/chart` with a dynamic `import()` so Recharts stays out of the first bundle, React Doctor `prefer-dynamic-import`) | developer | AD5-1 | M | F14 |
| 39 | ⏳ | AD5-3 | Search insight counter and panel | backend-developer, developer | AD5-1 | S | F14 |
| 40 | ⏳ | AD6-1 | Settings store with history; delivery, payment, shop details | backend-developer, developer | AD1 | M | F15 |
| 41 | ⏳ | AD6-2 | Move `POLICY` from code to settings; storefront reads it | backend-developer, developer | AD6-1 | M | F15 |
| 42 | ⏳ | AD6-3 | Announcement bar, homepage picks, policy page editor | developer | AD6-2 | M | F15 |
| 43 | ✅ | AD6-4 | Audit log viewer and export (also needed a read API: backend-developer work) | backend-developer, developer | AD1-2 | S | F15 |
| 44 | ⏳ | AD7-1 | Cron jobs with fixed-clock tests | backend-developer | AD3, AD6 | M | F15 |
| 45 | ⏳ | AD7-2 | Email notifications and daily summary (D3: in-app and click-to-send first) | backend-developer | AD7-1 | M | F15 |
| 46 | ⏳ | AD7-3 | New-order alert by polling, tab badge | developer | AD3-2 | S | F12 |
| 47 | ⏳ | AD7-4 | Barcode scan to pack | developer | AD3-4 | M | F12 |
| 48 | ⏳ | AD7-5 | AI assist (opt-in, proposals only, D7) | backend-developer, developer | AD2 | L | F15 |
| 49 | ⏳ | AD8-1 | Review gate for the admin dashboard: code-reviewer and ux-reviewer, then qa-tester | review agents | AD7 | M | F10 to F15 |
| 50 | ⏳ | AD8-2 | Owner approves commits, PR, backup, remote migrations, secrets, deploy | owner, devops | AD8-1 | S |  |

**Small follow-ups** (picked up when their area is next touched): AD1-4b second factor for admins (D12 says Google or TOTP; today admins use a password, so the owner decides: require Google sign-in for admins, or build TOTP with WebCrypto), AD1-4c sign-in alerts (need email, D3), {{FOLLOW_UPS}}.

*Size: S (under half a day), M (about a day), L (several days; consider splitting).*

### Built before it was queued

This work is merged into `main` but was never given queue rows. It is listed here so the record is complete. Feature IDs F05 to F09 are reserved for it in `GUIDE.md` but not assigned yet.

| Area | What's done | Commits | Branch, PR |
| --- | --- | --- | --- |
| Landing page | Hero video (plays on iPad and on Cloudflare), Best Sellers carousel that slides and keeps moving, flat category tiles, sliding navbar highlight, phone menu, link preview and browser colour | `e0c4149`, `9caabdd`, `99a0f2e`, `6e0a47a`, `c842d75`, `b4f5062`, `4726a58`, `75ea940`, `9cc3901`, `c06655f` | `dksk/feat/catalogue`, PRs #1, #2 |
| Catalogue and product page | Catalogue database, API and shop pages; product page; product search with starting points | `8569704`, `97a32bd`, `8073332`, `556571f` | `dksk/feat/catalogue`, `dksk/feat/user-dashboard` |
| Sign-in | Email and password, Google sign-in linked to a password account, swap between log in and create an account | `02d5dcb`, `1ff033f`, `924083e`, `ae155a1` | `dksk/feat/catalogue` |
| Customer area | Profile page, change password and sign out other devices, wishlist (migration 0014) | `806d71d`, `df61993`, `6ca9cb2`, `082f6b9` | `dksk/feat/user-dashboard`, PR #3 |
| Cart | Add to cart, cart panel with totals that count up and down, suggestions from an empty cart | `d2e0068`, `b8fad2e`, `5c57b01` | `dksk/feat/user-dashboard`, PR #3 |
| Admin polish after AD2 | Category chips in the editor, Add photos on a new product's first screen, "discounted price" wording, Featured removed and Bestseller given its own Home card | `ea10318`, `dc1d752`, `24982db`, `42459b4` | `dksk/feat/user-dashboard`, PR #3 |
| Review gate | The catalogue and login section passed review and QA | `5df7578` | `dksk/feat/catalogue` |

## Task details

### M0 Set up and ship the skeleton

| ID | Done when | Files |
| --- | --- | --- |
| M0-1 | Every `{{…}}` placeholder is filled in or deliberately left for later (listed here; find them with `grep -rnE "\{\{[A-Z0-9_]+\}\}" --exclude-dir=node_modules .`); the project slug is set everywhere; the Overview and States example pages are kept or replaced; typecheck, lint, test and build pass. | `CLAUDE.md`, `docs/*`, `.claude/agents/*`, `package.json`, `wrangler.jsonc`, `index.html`, `src/lib/app.ts` |
| M0-2 | `--primary`, `--primary-ink`, `--ring` and the washes use the brand colour in both themes; text 4.5:1 and UI parts 3:1 measured from the tokens and recorded in `DESIGN_SYSTEM.md` §2; logo and favicon in `public/`; checked at 375, 768 and 1280 px in light and dark with no console errors. | `src/index.css`, `index.html`, `public/`, `src/components/app-shell.tsx`, `docs/DESIGN_SYSTEM.md` |
| M0-3 | A one-paragraph brief (who, job, pain, success signal), the user flow, must-have vs later, and open questions for the owner; the feature added to `GUIDE.md` as Planned and broken into M1 tasks here. | `docs/GUIDE.md`, `docs/ROADMAP.md`, `docs/design/` |
| M0-4 | `.github/workflows/ci.yml` runs `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build` on every PR and passes on the M0 PR. | `.github/workflows/ci.yml` |
| M0-5 | `pnpm run deploy` succeeds; on the live URL `/` renders, `/api/health` answers `ok`, light and dark work, no console errors. The URL is in `CLAUDE.md` and `GUIDE.md`. | `wrangler.jsonc` |

### M1 {{FIRST_MILESTONE}}

| ID | Done when | Files |
| --- | --- | --- |
| M1-1 | {{ACCEPTANCE_CRITERIA}} | {{FILES}} |

### Admin dashboard (AD0 to AD8)

Full scope, feature list, data outline and security rules: [`design/admin-dashboard-roadmap.md`](./design/admin-dashboard-roadmap.md) (the "Done when" for each task is its row in section 9 of that file, plus the checks in `WORKFLOW.md` §2). Order: AD1 and AD2 can start now; AD3 waits for the checkout section's order schema (AD3-1). One review gate for the whole section after AD7, with extra backend reviews after AD1 and AD3.

## Owner decisions

| Date | Decision |
| --- | --- |
| 2026-12-12 | One build task at a time. Reviewer and QA agents run once per finished big section (a review gate), not after every task. Results must still follow every rule in this template. |
| 2026-12-21 | Admin dashboard: roles are customer and admin only (no staff role for now). |
| 2026-12-21 | Admin dashboard plan approved with every recommendation D2 to D13: orders schema shared with checkout; in-app alerts and click-to-send messages before email; an R2 bucket for photos; manual courier handoff first; AI assist opt-in and last; synthetic demo customers on demo and local only; stock decreases when an order is placed; refunds are recorded, money moves outside the app; admin lives at `/admin` in the same Worker; admins sign in with Google or TOTP, 12-hour session; extra reviews after AD1 and AD3. D6 (variants) is still to be settled before AD2-2: the recommendation is conditional. |
| 2026-12-22 | D6 (variants): not now. Products get optional text fields such as size and metal instead of variants with their own SKU, price and stock. AD2-8 stays queued and is built only if more than a few products need variants. |
| 2027-01-01 | AD6-4 activity log: its own "Activity" menu item at `/admin/audit` until AD6-1 builds Settings (same address afterwards); each change in plain words with the stored values on request; customers' own account actions are shown too, with a Who filter (everyone, admins only, one person); a History link in the product editor; the page opens newest first, 50 per page, with From and To dates. The CSV export holds exactly what the filters show, needs the password again (like other risky actions, D12) and writes its own `audit.export` row. |
| {{DATE}} | Never generate PNGs. Screenshots only as compressed JPEG (quality 60, CSS scale), few, after text checks. |
| {{DATE}} | Keep every shadcn component and brand file, even unused ones. |
| {{DATE}} | Seed and demo data come from real public content, never invented; one demo account per role, only when `DEMO_MODE` is on. |

## Risks

| Risk | Handling |
| --- | --- |
| Placeholders left in shipped text (`{{PROJECT_NAME}}` in the tab title) | M0-1 checks with `grep -rnE "\{\{[A-Z0-9_]+\}\}" --exclude-dir=node_modules .` |
| Brand colour fails contrast as text in dark mode | `--primary-ink` is a lighter tint in dark mode; measure it (M0-2) |
| Parallel build agents editing the same files | One build task at a time |
| A public site launches but can't be found (no Search Console, sitemap or meta tags; every URL the same `index.html`) | Record the two early decisions in `SEO_AND_DISCOVERABILITY.md` in `GUIDE.md` at the start; run the guide at launch with the compliance check |
| Public release without the compliance check (privacy, cookies, consents, deletion, accessibility, licences) | Before the first public release, the owner asks `project-manager` to turn `docs/PRE_LAUNCH_COMPLIANCE_CHECKLIST.md` into a release task; not earlier |
| Admin orders screens start before checkout and its order tables exist | AD1 and AD2 do not need orders; AD3 starts only after the AD3-1 checkpoint |
| Variants added after checkout is built would change stock, cart and orders | D6 settled 2026-12-22: no variants for now, optional text fields instead; revisit before the checkout section is built |
| Two password-change endpoints are now both on `main`: `POST /api/account/password` (customer Security page) and `POST /api/auth/password` (admin new-password screen; also clears the temporary-password flags and audits admins) | Still to do: keep one endpoint. Recommended: keep `/api/account/password` (it also handles Google-only accounts and has the screen), port into it clearing `must_change_password` and `temp_password_expires_at`, the 409 guard and the admin audit row, point `new-password-page.tsx` at it, then delete `/api/auth/password` and move its tests. Pick it up when the account or admin sign-in area is next touched |
| The live database and storage are behind `main`: migrations 0006 to 0014 have been run only locally, and the R2 bucket `jwerols-files` doesn't exist yet | Before the next deploy (owner approves each): back up the database, run the remote migrations, create the bucket (`docs/DEPLOY_AND_CI.md`) |
| The admin shell (AD1-5) and editor were built before the admin research and screens (AD0-2, AD0-3) | The admin review gate (AD8-1) checks the screens against `DESIGN_SYSTEM.md` §23; do AD0-2 and AD0-3 before AD3's order screens |
| Two devices add migrations with the same number | Resolved once (the wishlist was renamed `0006` → `0014`). Pull before adding a migration and use the next free number (`WORKFLOW.md`, Switching devices) |
| The dev server sometimes stops answering on `127.0.0.1` | Use http://[::1]:5173 or restart `pnpm dev` |

## Log

| Date | Update |
| --- | --- |
| {{DATE}} | Project created from the project starter: app shell, design system, agents, Worker with `/api/health`; typecheck, lint, test and build pass. |
| 2026-12-21 | Admin dashboard planned and approved (`docs/design/admin-dashboard-roadmap.md`): milestones AD0 to AD8 added; nothing built yet. |
| 2026-12-21 | AD1-1 built on `dksk/feat/admin-foundation` (not committed yet): migration 0006 adds `users.role` (customer, admin), `requireRole`, `/api/admin/*` guard with `GET /api/admin/me`, `role` in the signed-in user, `scripts/make-admin.mjs`, 9 new tests. Typecheck, lint, test (125) and build pass. Migration numbers are claimed by whoever merges first (parallel device). |
| 2026-12-21 | AD1-2 built on `dksk/feat/admin-foundation` (not committed yet): migration 0007 `audit_log` (append-only by trigger), `worker/audit.ts` (`auditStatement` goes in the same `db.batch` as the change, writes only if the change happened, hides secrets, caps size), 9 tests. Typecheck, lint, test (134) and build pass. Known gap: the first admin made by `scripts/make-admin.mjs` is not audited yet; admin changes through the API will be (AD1-3). |
| 2026-12-21 | AD1-3 built on `dksk/feat/admin-foundation` (not committed yet): migration 0008 (`disabled_at`, `must_change_password`, `temp_password_expires_at`), `worker/routes/admin-users.ts` (list, invite a new admin, change role, turn off and on, reset temporary password), `POST /api/auth/password`, disabled and temporary-password rules at sign-in and in sessions, a `disabled` Google error code (one line in `src/lib/auth.ts`). Review by `code-reviewer`: no blockers; 5 should-fix items all fixed (the "one admin can act" count now ignores unused or expired invites and the acting admin is rechecked in SQL; a turned-off admin can't be lowered to a customer; an expired temporary password ends its session; a turned-off account gets no Google session; deterministic guard tests added). React Doctor: 3 findings, 2 fixed (independent awaits), 1 left on purpose (`ui/chart.tsx`, unused until AD5-2). Doctor's score stays off (`--no-telemetry`, `docs/TESTING.md` §4). Typecheck, lint, test (161) and build pass. |
| 2026-12-21 | AD1-4 built on `dksk/feat/admin-foundation` (not committed yet): migration 0009 (`sessions.reauthed_at`); admin sessions end 12 hours after sign-in and use doesn't extend them; `POST /api/admin/reauth` and `requireRecentAuth` (10 minutes) on every admin account route, answering 403 with `code: "reauth_required"` so the app knows to ask; `ApiError.code` in the shared contract. Not built, by decision of scope: a second factor and sign-in alerts (see follow-ups); sign-out-everywhere is left to the user-dashboard branch. 10 new tests, checked by breaking each rule on purpose. Typecheck, lint, test (171) and build pass; React Doctor still has only the `ui/chart.tsx` finding. |
| 2026-12-21 | AD1-5 built on `dksk/feat/admin-foundation` (not committed yet): the admin shell. Routes `/admin`, `/admin/admins`, `/new-password`; `ADMIN_NAV`; the shared app shell takes `nav`, `label`, `actions` and a breadcrumb slot; admin code is lazy loaded; signed-out visitors go to `/login?next=…`, customers see no access; a 401 mid-session signs the page out with a toast; ⌘K / Ctrl K / `/` palette; account menu; Today page (honest empty state); Admins page with invite, reset password, turn off/on and make customer, a copy button for the one-time temporary password, and a password re-check dialog that repeats the action. Anyone with a temporary password is sent to the new-password screen first. Checked in Chrome at 1280, 768 (dark) and 375 with no overflow or console errors. Not done: the admin design pass (AD0-2, AD0-3) and a keyboard/axe audit, both left for the review gate. Open: the new-password screen uses `POST /api/auth/password`, which overlaps the user-dashboard branch's `/api/account/password` (see risks). |
| 2026-12-21 | AD1-6 built on `dksk/feat/admin-foundation` (not committed yet): `GET /api/config` (`demoMode`) and `POST /api/auth/demo { role }`, which answer 404 unless `DEMO_MODE` is `true`; the demo admin and demo customer are created on first use with a random throw-away password (no seed script, so nothing is ever written to the live database), and each use resets their role and clears an off switch; two buttons under the login form show only while the server says demo mode is on. `DEMO_MODE=false` is set in `vitest.config.ts`, `DEMO_MODE=true` in `.dev.vars.example`. 13 tests, and breaking the 404 check on purpose fails 6 of them. No products are seeded anywhere yet (only the category tree), so a fresh database has an empty catalogue; the demo accounts hold no data of their own either. A real catalogue seed is still to be decided (real public content only). Typecheck, lint, test (184), build pass; browser check at 375 px. |
| 2026-12-21 | AD1-7 mid-way review of AD1 done (not committed yet): `code-reviewer` found no blockers and six should-fix items, all fixed: the cache is now emptied on every sign-in and sign-out (an admin's list could show for the next person); someone with a temporary password no longer flashes through the admin shell; saving a new password no longer bounces back to the new-password page; the one-time temporary password dialog closes only with Done; demo mode needs `DEMO_MODE` to be exactly `true` and is refused when `ENVIRONMENT` is `production`; an already-taken demo address gives a clear 503 instead of a database error. Security review: nothing above the reporting bar. 188 tests (4 new). Left for later, by choice: invite audit row also keeping name and email, auth events (sign-in, reauth) in the audit log (check `SECURITY.md` §4), a failed `/me` fetch counted as signed out, a SECURITY.md note that the role route can promote any customer (admin only, password re-check), Google-only admins can't pass the password re-check, no front-end tests yet (guard, redirects, reauth retry), no test that reactivate refuses a stale actor. |
| 2026-12-21 | AD2-1 built on `dksk/feat/admin-catalogue` (branched from `dksk/feat/admin-foundation`; not committed yet): `GET /api/admin/products` (every status; search by name, SKU or category with the shop's own search; filters for status, category with its children, stock out/low/in, no photo, no description; seven sorts; paging; counts per status) and `POST /api/admin/products/status` (publish, unpublish or archive up to 50 at once; reports what moved and from where; one audit row per product, written in the same batch and only if the row changed). Screen `/admin/products`: search, status tabs with counts, four filters and sort kept in the address, select rows or the whole page, bulk Publish, Unpublish, Archive (confirm) with one Undo, paging, empty and no-match states. 13 new tests, and breaking the "already in that status" check fails 3. Checked in Chrome at 375, 768 (dark) and 1280 with 25 temporary test rows (removed again): no overflow, no console errors. Rows don't open an editor yet (AD2-2). The local database has no products, so the list is empty until some are added. |
| 2026-12-21 | AD2-5 built on `dksk/feat/admin-catalogue` (not committed yet): the category tree editor. Migration 0010 (`categories.hidden_at`); `GET/POST /api/admin/categories`, `PATCH /api/admin/categories/:id` (rename, move, hide), `PUT /api/admin/categories/order`, `DELETE` (only an empty category). The tree stays two levels deep (checked in the handler and again inside the SQL of each write); a category's slug never changes; a name is used once per parent; every change is audited in the same batch. Hiding takes a category and the ones under it out of the shop's `/api/categories`, suggestions and category pages (404); its products still show in the full shop and in search. Screen `/admin/categories`: tree with up and down buttons, an actions menu (edit, add subcategory, hide or show with Undo, delete when empty with confirm), add and edit dialog with a web address made from the name. The product list's category filter now reads the admin list so hidden categories still filter. 17 new tests. Checked in Chrome at 375, 768 (dark) and 1280: no overflow, no console errors; added, moved, hid and deleted a test category (removed again). The other device may also add a `0010_*` migration: whoever merges second renames. |
| 2026-12-22 | AD2-4 built on `dksk/feat/admin-catalogue` (not committed yet): price, sale price and stock can be edited from the product list, one product by pencil or the chosen ones by "Edit prices and stock" (set, add or subtract, percent; sale set, percent off or remove; stock with a reason), with a preview of every before and after and one Undo. Writes are guarded by the product's `updated_at` so a change made in between is never overwritten; stock changes go to the append-only `stock_movements` table (migration 0011) and every edit is audited. Not built yet: showing the stock history. Review fixes for AD2-1 and AD2-5: hidden categories no longer leak through a parent's list, its count, shopper search or a product page (`category.hidden`; a small edit in `product-page.tsx`, the other device's file, drops the category links for a hidden category); a no-op category save writes no audit row; category saves and creates are guarded against two admins at once; bulk Undo of a status change only touches products still where it left them; Move up and down keep keyboard focus; copy fixes and a "Hidden by parent" badge. Follow-up for AD2-2: publishing has no checks yet (photo, description), so the publish checklist belongs there. 250 tests pass; React Doctor shows only the known `chart.tsx` warning. |
| 2026-12-22 | AD2-7 built on `dksk/feat/admin-catalogue` (not committed yet): products can be exported to a CSV file and imported from one. The export has the import's columns (sku, name, category, price, sale_price, stock, material, color, description) plus status; cells that start with = + - or @ get a quote in front so a spreadsheet can't run them, and the import takes it off again. The import checks the whole file first and lists every problem by line; it saves only a file with none, all at once. A new SKU adds a **draft** (an import never publishes) with a `received` stock movement; an existing SKU changes only price, sale price and stock, guarded by the product's revision; every row is audited. Up to 200 rows and 1 MB. No new dependency (own parser in `worker/csv.ts`). Not built: importing photos, updating names or categories from a file. 264 tests pass; React Doctor shows no issues. |
| 2026-12-22 | AD2-2 built on `dksk/feat/admin-catalogue` (not committed yet), with D6 settled as no variants (optional text fields): admins can add a product and edit every field at `/admin/products/new` and `/admin/products/:id`: name, SKU, address, description, category, price, sale price, stock (with a reason when it changes), material, colour, a new optional size (migration 0012, shown on the product page), featured and bestseller, and the search title and description with a live search-result preview. New products start as drafts. Saving checks the revision the page read (409 if someone else changed it), writes the change and an audit row together, and records stock changes in the stock history. A status panel has Publish, Unpublish and Archive with a checklist. **Publishing now needs a description** (server-side, for the list's bulk Publish too; the list tells you which products were skipped); the photo check waits for AD2-3. The product list rows now open the editor, with an Add product button. Not built: photos (AD2-3), save and add another and duplicate (AD2-6), scheduled publish. 276 tests pass; React Doctor shows no issues. One more small edit in the other device's `product-page.tsx`: a Size row in the details. |
| 2026-12-23 | AD2-3 built on `dksk/feat/admin-catalogue` (not committed yet): photos in the product editor. Add several at once (the phone camera works through the file picker); a big photo is scaled to 1600 px and saved as JPEG in the browser before upload, and the server still checks size (5 MB), the file's first bytes (JPG, PNG or WebP only, never SVG or HTML) and the name. Each photo has a description (a starting one is filled in), a Move earlier and Move later (the first is the cover) and Remove with a confirm; every change is audited. Up to 10 photos per product. Bytes live in R2 (`FILES` binding in `wrangler.jsonc`, local simulation for dev and tests), the list in `product_images` (migration 0013 adds `r2_key`). A draft's photos are served only to admins; a published product's are public, with `nosniff` and a sandboxing CSP. **Publishing now needs a photo too**, and a published product can't lose its last photo. Not built: manual crop to 4:5 (the shop crops to fit), drag to reorder, a cron to clean up left-over objects. **Before the first deploy the owner creates the bucket: `npx wrangler r2 bucket create jwerols-files`** (D4 approved it; I haven't created anything remotely). 286 tests pass; React Doctor shows no issues. |
| 2026-12-31 | Roadmap brought up to date after pulling the other device's work. PR #3 (`dksk/feat/user-dashboard`, which had `dksk/feat/admin-catalogue` merged in) is on `main`, so every entry above marked "not committed yet" is now committed and merged. The milestone table, queue and dashboard now show this: AD1 done, AD2 done except AD2-6 (AD2-8 deferred), CI in place (M0-4), one deploy without a recorded URL (M0-5). The storefront and customer-area work that never had queue rows is listed under "Built before it was queued". Risks updated: both password endpoints are now on `main`, the live database and R2 are behind, and the admin screens came before their design tasks. Local database migrated to 0014. Next: AD2-6. |
| 2026-12-31 | AD2-6 built on `dksk/feat/admin-catalogue-extras` (not committed yet). **Duplicate:** a copy button on each product row and a Duplicate button in the editor open `/admin/products/new?from=:id`, a new draft filled from the saved product. SKU, web address, stock, Bestseller and the search texts start empty; photos aren't copied, and a note says so. **Add and start another:** a second button on the new-product form saves the product, shows a toast with "Open it", and clears the form with the cursor in Name. **Last category:** a new product starts in the category of the last one added in this browser (`localStorage`, ignored when blocked or when the category is gone). **Catalogue health:** `GET /api/admin/products/health` counts products without a photo or a description (every status, so the counts match the list's filters) and lists names used by more than one non-archived product, ignoring case and outer spaces (up to 20 groups, with the full count). A card above the product list shows them: buttons filter the list, and each repeated name links to its products by SKU. When nothing needs fixing it shows a single line saying so. Margin hints left out because no cost prices are stored. 3 new tests (313 in all); typecheck, lint and build pass; React Doctor finds no issues. Checked in Chrome at 375, 768 and 1280 px in light and dark: no sideways scroll and no console errors from this change. Saving a duplicate with "Add and start another" kept the category, also after a reload; the two test drafts were removed afterwards. Seen while testing: two product photos in the local database have no file in local R2, so their thumbnails 404 (local data only). Not done: `docs/GUIDE.md` has no admin route details to update yet. |
| 2027-01-01 | AD6-4 built on `dksk/feat/admin-audit-log` (not committed yet), after the owner settled placement, wording, export rules and scope (see Owner decisions). **API:** `GET /api/admin/audit` with filters for who (a person, `admins` or `system`), record type (product, category, user), one record, action and a time range, newest first, 50 per page. It returns each record's name today and everyone who appears in the log. `POST /api/admin/audit/export` takes the same filters, needs a password check from the last 10 minutes (`requireRecentAuth`), sends at most 2,000 rows (not 5,000: each row can carry up to 16 KB of before and after, and the Worker's memory is limited) and then writes an `audit.export` row, so the file never contains its own record. **Plain words:** `shared/audit.ts` turns every logged action and field into sentences ("Changed price or stock", "Price: NPR 5,000 → NPR 4,500"). The page and the CSV's summary column both use it, and an action it doesn't know yet still reads sensibly. **Page:** `/admin/audit` ("Activity" in the admin menu) with Who, Record type, Action and From/To date filters kept in the address, a "Show details" table of the stored values per change, paging, empty and no-match states, and Export with the password dialog. That dialog moved from the Admins page to `src/features/admin/reauth.tsx` so both use it. Category reorders read "Top-level categories" or "Categories under …", and deleted records read "a deleted product". **Product editor:** a History link opens the log filtered to that product. The editor's buttons moved into their own component to keep React Doctor's complexity rule. 10 new tests (323 in all); removing the password check on purpose fails 2 of them. Typecheck, lint and build pass; React Doctor finds no issues in the 13 changed files. Checked in Chrome at 375, 768 and 1280 px in light and dark: no sideways scroll, with or without details open, and no console errors. Filters, Clear filters, the History link and a real export (file, toast, and the export showing up in the log) all work. The three test exports left `audit.export` rows in the local log, which can't be deleted (by design). Not built: a History link on categories and admins, and a retention rule for old rows. |

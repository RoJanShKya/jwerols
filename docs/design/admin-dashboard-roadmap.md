# Admin dashboard: brief, scope and roadmap (approved 2026-12-21)

Follows `docs/WORKFLOW.md` (plan, cost, design, build, review gate), `docs/SECURITY.md`, `docs/DESIGN_SYSTEM.md` (§1, §3, §11 to §14, §23) and `docs/design/storefront-brief.md`. Nothing here is built yet. Approved by the owner on 2026-12-21 (roles: customer and admin; every recommendation in section 10 accepted). Milestones are in `docs/ROADMAP.md` and features in `docs/GUIDE.md` (F10 to F15); status lives only in the roadmap. Task ids start with `AD`.

## 1. Brief

| | |
| --- | --- |
| Who | The shop owner (role: admin). A second role for helpers is not planned now (owner decision, 2026-12-21: roles are customer and admin only). One shop, not a marketplace. Mostly on a phone between other jobs, sometimes at a desk. |
| Job | Keep the shop running: add and price products, receive orders, pack and hand them to a courier, collect cash on delivery, handle returns and warranty claims, answer customers, and see how the shop is doing. |
| Pain to remove | Retyping what the system already knows, remembering what is waiting, counting stock by hand, copying addresses into courier forms, hunting for an order by phone number, doing the same edit on 20 products one by one. |
| What "0% hard work" means here | Nobody can make it literally zero. The goal: **the system remembers, calculates, fills in and reminds; the admin only decides.** Every screen answers "what needs me?" first, offers the likely next action as one button, and does repeated work in bulk. |

**Success signals (targets to validate with the owner, then measure):**

| Signal | Target |
| --- | --- |
| Morning check: "what needs me today?" | Answered on the first screen with no clicks, under 2 minutes |
| New order to "handed to courier" | Select, confirm and print slips for a whole batch in 3 interactions, not per order |
| New product with photos | Under 90 seconds on a phone |
| Stock | Never oversold: stock moves in the same database batch as the order |
| Safety | Every admin write has an audit row and a confirm or an Undo; no customer can reach any admin screen or route |

## 2. Where we start (read from the code, 2026-12-21)

| Exists | Missing, and why it matters |
| --- | --- |
| Catalogue tables: `categories` (tree), `products` (price, `sale_price`, `stock`, `status` draft/active/archived, featured, bestseller, SEO fields), `product_images` (migration 0002) | **No role on `users`** (0003): nobody can be an admin yet |
| Public catalogue and search API (`worker/routes/catalogue.ts`, `worker/search.ts`) | **No cart, checkout or orders** (storefront milestone "cart and checkout"): the admin's busiest screens have no data until they exist |
| Accounts: password and Google sign-in, sessions, rate limits, CSRF (`worker/auth.ts`, `csrf.ts`, `rate-limit.ts`) | No `/api/admin/*`, no `requireRole`, no audit log |
| App shell with `NAV` for sections (`src/components/app-shell.tsx`, `src/lib/nav.ts`); only Welcome is listed | No `/admin` routes in `src/lib/route.ts` |
| Policy constants (`POLICY` in `shared/api.ts`: 1-year warranty over NPR 500, 7-day returns, earrings non-returnable) | Policy numbers live in code, so the owner can't change them; the storefront brief wants one set of numbers |
| Recharts is already a dependency; R2 binding is commented out in `wrangler.jsonc` | No file storage for product photos (needs an R2 bucket: owner OK) |
| Owner decisions: delivery NPR 100 in the valley, COD in the valley only, outside the valley prepaid via eSewa or Khalti, 7-day returns, 1-year warranty claimed through Instagram | No payment, courier or email integrations; eSewa and Khalti come after COD |

**Order of work matters.** Foundation and catalogue management (AD1, AD2) can be built now. Orders (AD3) need the checkout section's `orders` tables first; the two plans must agree on that schema before either builds it (decision D2).

## 3. Principles: how the admin earns "0% hard work"

Each is a rule a reviewer can check.

1. **Inbox first.** The home screen is a "Needs attention" list ranked by urgency (new orders, low stock, COD to collect, pending returns, warranty claims, unanswered messages), each with its one-tap action. No charts above the fold (DESIGN_SYSTEM §1.1, §3.2).
2. **One primary action per screen, in the right place.** Orders: "Confirm". Packed batch: "Print slips". Product: "Publish". Everything rare sits in a `…` menu (§1.2, §3.13).
3. **Bulk by default.** Every list supports select-many with a sticky action bar: change status, price, stock, category, publish, archive, export, print.
4. **Defaults and carry-over.** New product copies the last used category and sale rules; "Duplicate" is one click; the system never asks for what it knows (Tesler, §3.5).
5. **Undo over "Are you sure?".** Reversible actions apply at once with an Undo toast that runs in `onClose` (§13); only truly destructive actions (delete, refund record, block customer) use `AlertDialog` that repeats the action name (§1.3).
6. **Forgiving input** (Postel, §3.6): paste a phone number in any format, prices as "1,500" or "1500", drag many photos at once; the server normalises and the form says what it did.
7. **Search and keyboard everywhere.** ⌘K / Ctrl+K finds an order by number, phone or name, a product by name or SKU, a customer, and runs actions ("New product", "Go to orders"). Lists have saved filters. Shortcuts are shown, never required.
8. **Phone first.** Targets 44 px, tables turn into cards below 640 px (§11), bottom-sheet dialogs, camera for product photos and barcode scanning.
9. **Honest numbers.** Every figure says its period and source; no vanity metrics; empty means "no data yet", never zeros that look real.
10. **Calm and consistent.** Same components as the storefront and shell: `Page`, `ListCard`, `ListRow`, `EmptyState`, `FormField`, `notify()`. New patterns are written into `DESIGN_SYSTEM.md` §22 the same day.
11. **The server enforces everything.** The UI only hides what a role can't use (GUIDE principle; SECURITY §4).

## 4. Roles

Decided by the owner (D1, 2026-12-21): two roles. Today there is only a customer.

| Role | Can |
| --- | --- |
| customer | Everything on the storefront; own account and own orders |
| admin | Everything in the admin dashboard, including products, orders, customers, settings, refunds record, exports and the audit log |

Adding a helper later means one new value in the `role` column and a permission table; nothing in the plan blocks it. Until then, every `/api/admin/*` route requires `admin`, which keeps the permission checks simple and fully testable (every route is called once as a customer and must answer 403, or 404 where the route shouldn't reveal itself).

Rules from `docs/SECURITY.md` §1 and §4 that apply: no self sign-up to the admin role (an admin is made by the one-off script or by another admin); the first admin is made by a one-off script, not by whoever signs up first; a person can't raise their own role or remove the last admin; the role is read from the database on every request, never from the body or a cookie; temporary passwords for invites (12 characters, 72 hours); changing a role ends that person's other sessions.

Extra for admin accounts (decision D12): a shorter session than customers (12 hours, not sliding), Google sign-in or a second factor, and a password re-check before the riskiest actions (export, role change, deleting a product with orders).

## 5. Sitemap

All under `/admin`, one shell, listed in `NAV` per role. Overlays: ⌘K, order quick view, product quick edit, notifications.

| Section | Route | What it is |
| --- | --- | --- |
| Today | `/admin` | Needs-attention inbox, today's numbers, quick actions |
| Orders | `/admin/orders`, `/admin/orders/:number` | Queue by status, order detail, batch pack and ship, returns |
| Products | `/admin/products`, `/admin/products/new`, `/admin/products/:id` | List with bulk edit, editor, import and export |
| Categories | `/admin/categories` | Tree editor, order, visibility |
| Stock | `/admin/stock` | Low stock, quick count, movement history, restock |
| Customers | `/admin/customers`, `/admin/customers/:id` | Directory, history, notes, account help, data requests |
| Returns and warranty | `/admin/returns` | Return requests (7-day rule) and warranty claims, one queue |
| Reports | `/admin/reports` | Sales, products, payments and COD cash, exports |
| Content | `/admin/content` | Announcement bar, homepage picks, policy page text |
| Settings | `/admin/settings` | Shop details, delivery, payments, policy numbers, notifications, admins, audit log |

## 6. Feature catalogue

Priority: **P0** the admin can't run the shop without it · **P1** removes real daily work · **P2** extra, owner opt-in. Milestone is where it is built (§9).

### 6.1 Foundation (AD1)

| Id | Feature | P | Notes |
| --- | --- | --- | --- |
| AD-F1 | Roles on users, `requireRole`, admin-only API prefix, refusals tested per role | P0 | Migration 0006; one-off first-admin script |
| AD-F2 | Audit log: who, what, which record, before and after, when (server-stamped); never edited | P0 | Written in the same batch as the change; viewer in Settings (AD6) |
| AD-F3 | Admin shell: `/admin` routes, role-gated `NAV`, breadcrumbs, ⌘K, theme, `NoAccessPage` | P0 | Reuses `app-shell.tsx`; storefront keeps its own layout |
| AD-F4 | Admin invites with temporary passwords, promote or demote, deactivate; last-admin protection | P0 | SECURITY §1, §4 |
| AD-F5 | Demo accounts per role (admin, customer) behind `DEMO_MODE`, with the 404 test | P0 | WORKFLOW §9 |
| AD-F6 | Admin session hardening, re-auth for risky actions, sign-in alerts | P1 | D12 |

### 6.2 Catalogue management (AD2)

| Id | Feature | P | Notes |
| --- | --- | --- | --- |
| AD-C1 | Product list: search (reuses the storefront search), filters (status, category, stock, price, missing photo, missing description), sort, bulk select | P0 | Table becomes cards below 640 px |
| AD-C2 | Product editor: name, slug (auto, editable), SKU (auto-suggested), description, category, price, sale price (checked against price), material, colour, stock, featured and bestseller flags, SEO title and description (with a live search-result preview) | P0 | Fields already exist in `products` |
| AD-C3 | Draft, active, archived with Publish, Unpublish and Archive; scheduled publish | P0 / P2 | Archived products keep their orders |
| AD-C4 | Photos: multi-upload, drag to reorder, first is the cover, alt text required, phone camera, crop to the shop's 4:5 ratio, auto-resize | P0 | R2 bucket (D4); SECURITY §6 (size cap, allow-list, magic bytes, safe names) |
| AD-C5 | Inline edit of price, sale price and stock in the list; bulk price change (set, add, percent) with a preview of every change before applying | P1 | One Undo for the whole batch |
| AD-C6 | Duplicate product, "save and add another", remember last category | P1 | |
| AD-C7 | Category tree editor: add, rename, reorder, move, hide; slug stays stable once used | P1 | Migration comment in 0002 promised this |
| AD-C8 | CSV import (with a dry run that lists every row's problem) and export | P1 | New dependency not needed: parse in the Worker |
| AD-C9 | Catalogue health: products with no photo, no description, price below zero margin hints, duplicate names | P1 | Feeds the inbox |
| AD-C10 | Variants (size, metal) with their own SKU, price and stock | P1 | Storefront brief defers variants; **decision D6** because it changes stock, cart and orders |
| AD-C11 | Bulk edit tags and collections (bestseller, new arrival), seasonal collections | P2 | |

### 6.3 Orders and fulfilment (AD3, needs checkout)

| Id | Feature | P | Notes |
| --- | --- | --- | --- |
| AD-O1 | Order queue with status tabs and counts (New, To pack, To ship, Shipped, Delivered, Returns, Cancelled), search by order number, phone, name | P0 | Default tab is what needs action |
| AD-O2 | Order detail: items with photos, customer, address, delivery fee, payment method and status, timeline of every change, internal notes | P0 | Whole row of facts, one primary button for the next step |
| AD-O3 | Status flow: new, confirmed, packed, shipped, delivered; cancelled; returned. Only valid moves are offered; each move is audited | P0 | Server rejects invalid jumps |
| AD-O4 | Stock moves with the order, atomically: decrement on placement, restock on cancel or return, never negative (`CHECK (stock >= 0)` already exists) | P0 | D9 decides decrement timing |
| AD-O5 | Batch actions: confirm many, mark packed, print packing slips and courier labels for a selection | P0 | One print sheet, plain HTML print styles, no dependency |
| AD-O6 | Cash on delivery tracking: expected cash per order, marked collected, daily and per-courier totals, mismatch flag | P0 | Valley only (owner decision) |
| AD-O7 | Delivery zone check: valley or outside; COD blocked outside; fee from Settings | P0 | Shown before payment (storefront rule), re-checked on the server |
| AD-O8 | Customer messages from an order: one-tap message templates (confirmed, shipped, delayed) opened in WhatsApp, Viber, SMS or email with the order filled in | P1 | Click-to-send links cost nothing and need no provider account |
| AD-O9 | Courier handoff: copyable address block and a handoff sheet per courier; tracking number field; later an API per partner | P1 / P2 | D5; provider rules checked before any integration |
| AD-O10 | Returns: request queue, the 7-day window and the earrings exception computed from `POLICY`, accept, reject with reason, receive, restock or write off, record refund | P0 | Refunds are recorded here, money moves outside the app (D10) |
| AD-O11 | Warranty claims: log a claim from Instagram or any channel, link to the order, photo proof, status, outcome; eligibility computed (1 year, over NPR 500) | P1 | Owner decision: claims arrive on Instagram |
| AD-O12 | Manual order entry (phone or Instagram orders) with customer lookup and the same stock and fee rules | P1 | Many Nepali shops take orders by message |
| AD-O13 | Edit before shipping: change address, items, quantity; every change audited and the customer's total re-checked | P1 | |
| AD-O14 | Prepaid orders: payment status confirmed on the server through the provider, never from the browser; unpaid orders auto-cancel after a set time and restock | P1 | Waits for eSewa or Khalti (after COD) |
| AD-O15 | Order export for the accountant, by date range | P1 | Audited, admin only |

### 6.4 Customers (AD4)

| Id | Feature | P | Notes |
| --- | --- | --- | --- |
| AD-U1 | Directory with search by name, phone, email; guest orders grouped by phone | P0 | |
| AD-U2 | Profile: orders, lifetime spend, returns count, addresses, notes, tags | P1 | |
| AD-U3 | Account help: send password reset, end sessions, change email after a check | P1 | Never shows or sets a password |
| AD-U4 | Block or unblock an account or phone (repeat COD refusals) with a reason, audited | P1 | Shown at order time as a warning, not a silent block |
| AD-U5 | Data requests: export one person's data, delete or anonymise an account while keeping order totals for accounts | P1 | `PRE_LAUNCH_COMPLIANCE_CHECKLIST` §11; compliance work itself waits for the owner's go-ahead |
| AD-U6 | Marketing consent record (who, when, text version) and unsubscribe handling | P2 | Only when marketing email exists; §7 and §12 of the checklist |

### 6.5 Today, reports and insight (AD5)

| Id | Feature | P | Notes |
| --- | --- | --- | --- |
| AD-D1 | "Needs attention" inbox: new orders, orders waiting to pack, COD not collected after N days, low or out-of-stock, pending returns and warranty claims, products missing photos | P0 | Each row has its one-tap action |
| AD-D2 | Today strip: orders, revenue, COD to collect, average order value, compared with the same weekday last week | P0 | |
| AD-D3 | Sales over time (day, week, month) with a date range and comparison | P1 | Recharts, already installed; follow the `dataviz` skill (accessible colours, table view alternative) |
| AD-D4 | Top and slowest products, category mix, valley vs outside split, payment method split | P1 | |
| AD-D5 | Search insight: what shoppers searched for with no results (words only, never a person) | P1 | Tells the owner what to stock; needs a small counter table |
| AD-D6 | Stock forecast: "runs out in about N days" from recent sales | P2 | Simple average, labelled as an estimate |
| AD-D7 | Daily summary message at a set time (what sold, what needs doing) | P2 | Cron plus email (D3) |
| AD-D8 | Reports export (CSV) and saved report presets | P2 | |

### 6.6 Content and settings (AD6)

| Id | Feature | P | Notes |
| --- | --- | --- | --- |
| AD-S1 | Shop details: name, contact, Instagram and social links, business address | P0 | Compliance business-details item |
| AD-S2 | Delivery: valley fee (NPR 100), outside-valley rule once decided (flat or quoted, open question 1 of the brief), cut-off time text | P0 | One source for storefront and checkout |
| AD-S3 | Payment methods on or off, COD limit, valley-only rule | P0 | COD first; wallets later |
| AD-S4 | Policy numbers (return days, non-returnable categories, warranty length and price threshold) moved from `POLICY` in code to settings, read by the storefront | P0 | One set of numbers everywhere (research rec 1). Changing them needs a version history |
| AD-S5 | Announcement bar text and on/off; homepage picks (featured, bestsellers, category tiles order) | P1 | Hero video stays a developer asset |
| AD-S6 | Policy page text editor with preview and history | P1 | |
| AD-S7 | Admin list, invites, promote or demote, deactivate | P0 | Built in AD1, surfaced here |
| AD-S8 | Notification settings: who gets which alert and how (in-app, email) | P1 | |
| AD-S9 | Audit log viewer with filters (who, what, record, date) and export | P1 | |
| AD-S10 | Backup status and one-click export of the catalogue and orders (admin only, audited) | P2 | Real backups are the D1 export and Time Travel in `DEPLOY_AND_CI.md` §5; this is a convenience |

### 6.7 Automation and extras (AD7, all owner opt-in)

| Id | Feature | P | Notes |
| --- | --- | --- | --- |
| AD-X1 | Daily Cron Trigger (`17 3 * * *` pattern, `BACKEND_CLOUDFLARE.md` §7): expire sessions and old rate-limit rows, cancel unpaid prepaid orders, build the low-stock list, send the daily summary. Idempotent, batched, tested with a fixed clock | P1 | |
| AD-X2 | Email notifications (new order, low stock, return request) | P1 | Needs a mail provider and a secret: D3 |
| AD-X3 | New-order alert inside the admin: refresh every 30 to 60 seconds through `useResource`, a quiet sound that is off by default, a badge in the tab title | P1 | Durable Object or WebSocket only if polling proves too slow (BACKEND §4: start with D1) |
| AD-X4 | Barcode or QR scan to pack: scan the SKU on the phone camera to tick items off and catch a wrong item | P2 | Browser `BarcodeDetector` where supported, typed SKU as fallback; no dependency |
| AD-X5 | Installable on the phone home screen (web app manifest) for the admin only | P2 | |
| AD-X6 | Inventory ledger: every stock change with reason (sale, return, count, manual) and who | P1 | Needed for trust in the numbers; small table |
| AD-X7 | Coupons and discount rules | P2 | Brief lists coupons as later |
| AD-X8 | Reviews moderation | P2 | Only once real reviews exist (brief: no fake reviews) |
| AD-X9 | AI assist, always a proposal the admin reviews: draft a product description **only from facts the owner typed** (the brief forbids material claims such as "tarnish-free" until the owner confirms them); suggest alt text; draft a customer reply; a weekly "what changed" summary. Quotas, spend limit and a no-key fallback per `AI_FEATURES.md` | P2 | D7; needs `ANTHROPIC_API_KEY`; AI content is labelled |
| AD-X10 | Multi-language admin (Nepali labels) | P2 | The storefront Nepali switch is also "later" |

## 7. Data and API additions (outline, finalised by `backend-developer`)

Migrations are new numbered files, never edits; numbers below are provisional, because two devices work in parallel and the first branch to merge keeps its number; each is tested fresh and on existing data. Remote runs need a backup and the owner's go-ahead.

| Migration | Adds | For |
| --- | --- | --- |
| 0006 | **Built (AD1-1):** `users.role` (`customer`, `admin`, default `customer`; a `CHECK` list so a new role is one migration) | AD1 |
| 0007 | **Built (AD1-2):** `audit_log` (id, at, actor_id, action, entity, entity_id, before_json, after_json), append-only | AD1 |
| 0008 | **Built (AD1-3):** `users.disabled_at`, `users.must_change_password`, `users.temp_password_expires_at` | AD1 |
| 0009 | **Built (AD1-4):** `sessions.reauthed_at` | AD1 |
| 0007 | `settings` (key, value, updated_by, updated_at) and `settings_history`; `stock_movements` | AD2, AD6 |
| 0008 | R2 media rows: `product_images` gets size, width, height, `r2_key` (url stays for seeded images) | AD2 |
| 0009 | Orders tables **come from the checkout section** (`orders`, `order_items`, `order_events`, `payments`); admin adds `order_notes`, `cod_collections`, `returns`, `warranty_claims` | AD3 |
| 0010 | `customer_notes`, `customer_flags`, `data_requests` | AD4 |
| 0011 | `search_misses` (word, count, day), `notifications` | AD5, AD7 |

API: everything under `/api/admin/*`, one router per area (`worker/routes/admin-*.ts`), every route in the checklist of `SECURITY.md` §4 and §10: identity from the session, `requireRole`, zod on every body, access condition in SQL, `revision` with 409 on edits that can race (two admins, or two tabs, editing one order), `meta.changes` checked, an audit row, and a test that calls it as a refused role and as another person. Types go in `shared/api.ts`. List endpoints are paged with a hard cap; exports stream.

## 8. Security and privacy specifics for the admin

| Risk | Handling |
| --- | --- |
| A stolen admin session | Short non-sliding session, Google sign-in or a second factor (D12), re-auth for export and role change, sign-in alerts, one-tap "sign out everywhere" |
| A customer reaching admin data | Role checked on the server per route; a test calls every admin route as a customer and expects a refusal |
| Mass data export | Admin only, audited, rate limited, no customer data in logs |
| Order or stock race (two people, two tabs) | `revision` 409 on edits; stock changes in one `db.batch` with a guarded `UPDATE ... WHERE stock >= ?` |
| Uploads | Size cap while streaming, allow-list, magic bytes, safe names, R2 keys not user names (SECURITY §6) |
| PII in logs, analytics and AI prompts | Log counts and ids only; search insight stores words, never people; AI prompts contain no customer data |
| Demo switches in production | Demo routes answer 404 unless `DEMO_MODE`; a test proves it; new settings listed in `ENV_AND_SECRETS.md` |
| Payment trust | Wallet payment status confirmed server to provider, never from the browser |

## 9. Milestones and queue

One build task at a time, top to bottom; one branch and one PR per milestone, one commit per task, every commit typechecks alone. Every task ends with `pnpm typecheck`, `lint`, `test`, `build`. Tasks with UI start with `product-designer`. **One review gate for the whole admin dashboard** (`code-reviewer` then `ux-reviewer` and `qa-tester`) after AD7; because the section is big and touches money and permissions, a backend-only `code-reviewer` pass plus the `security-review` skill also runs after AD1 and AD3 (decision D13). Status goes in `ROADMAP.md` only, after approval.

| Milestone | Branch | Outcome | Size |
| --- | --- | --- | --- |
| **AD0** Decide and design | `dksk/docs/admin-dashboard-plan` | Owner answers section 10; research and flows done | M |
| **AD1** Foundation | `dksk/feat/admin-foundation` | An admin can sign in to a role-gated, empty admin shell; every change is audited | L |
| **AD2** Catalogue management | `dksk/feat/admin-catalogue` | The owner manages products, photos, categories and stock without a developer | L |
| **AD3** Orders and fulfilment | `dksk/feat/admin-orders` | New order to courier in batches, COD tracked, returns and warranty logged | L |
| **AD4** Customers | `dksk/feat/admin-customers` | Find anyone fast, help with accounts, handle data requests | M |
| **AD5** Today and reports | `dksk/feat/admin-today` | The inbox and honest numbers | M |
| **AD6** Content and settings | `dksk/feat/admin-settings` | Policy, delivery, payments and admins are editable; audit log is readable | M |
| **AD7** Automation and extras | `dksk/feat/admin-automation` | Cron jobs, notifications, scanner, ledger; AI only if approved | M |
| **AD8** Review gate and release | same branch of AD7 | Reviewers and QA pass; owner approves the commit, PR, backup, remote migrations and deploy | S |

| # | Id | Task | Agent | Depends on | Size |
| --- | --- | --- | --- | --- | --- |
| 1 | AD0-1 | Owner answers decisions D1 to D13 (section 10) | owner, `project-manager` | none | S |
| 2 | AD0-2 | Research: how Shopify, WooCommerce and Medusa admins handle the inbox, bulk edit and order flow; what Nepali shops use for couriers and COD (`docs/RESEARCH.md`, public pages only) | `product-designer` | AD0-1 | M |
| 3 | AD0-3 | Flows and low-fidelity screens: Today, Orders, Product editor; design notes added to `DESIGN_SYSTEM.md` §22 | `product-designer` | AD0-2 | M |
| 4 | AD1-1 | Migration 0006, `requireRole`, first-admin script, role tests (every refusal) | `backend-developer` | AD0-1 | M |
| 5 | AD1-2 | Audit log table and `audit()` helper used inside write batches, with tests | `backend-developer` | AD1-1 | S |
| 6 | AD1-3 | Admin invites, temporary password flow, promote or demote, deactivate, last-admin guard | `backend-developer` | AD1-2 | M |
| 7 | AD1-4 | Admin session hardening and re-auth for risky actions (per D12) | `backend-developer` | AD1-3 | M |
| 8 | AD1-5 | Admin shell: routes in `route.ts`, role-gated `NAV`, breadcrumbs, ⌘K, no-access page; kept out of the storefront bundle by lazy loading | `developer` | AD0-3, AD1-1 | M |
| 9 | AD1-6 | Demo accounts per role and seed (real public content only) with the `DEMO_MODE` 404 test | `backend-developer` | AD1-3 | S |
| 10 | AD1-7 | Backend review of AD1 (`code-reviewer`, `security-review`) | `code-reviewer` | AD1-6 | S |
| 11 | AD2-1 | Admin product list API and screen: search, filters, sort, paging, bulk select | `backend-developer`, `developer` | AD1 | M |
| 12 | AD2-2 | Product editor API and screen: all fields, drafts, slug and SKU suggestions, SEO preview, `revision` | `backend-developer`, `developer` | AD2-1 | L |
| 13 | AD2-3 | R2 bucket (owner OK), upload route with safety rules, gallery with reorder, alt text, crop and resize | `backend-developer`, `developer` | AD2-2, D4 | L |
| 14 | AD2-4 | Inline and bulk price and stock edit with preview and one Undo; `stock_movements` | `backend-developer`, `developer` | AD2-2 | M |
| 15 | AD2-5 | Category tree editor | `backend-developer`, `developer` | AD2-1 | M |
| 16 | AD2-6 | Duplicate, save and add another, last-category memory, catalogue health list | `developer` | AD2-2 | S |
| 17 | AD2-7 | CSV import (dry run first) and export | `backend-developer`, `developer` | AD2-4 | M |
| 18 | AD2-8 | Variants, if D6 says now: migration, editor, stock per variant, and the matching change to the storefront product page | `backend-developer`, `developer` | D6 | L |
| 19 | AD3-1 | **Checkpoint:** the checkout section's order schema is merged and agreed | `project-manager` | checkout section | S |
| 20 | AD3-2 | Order queue and detail with the status flow, timeline, notes | `backend-developer`, `developer` | AD3-1 | L |
| 21 | AD3-3 | Atomic stock with orders, cancel and restock, race tests | `backend-developer` | AD3-2 | M |
| 22 | AD3-4 | Batch confirm, pack, print slips and labels | `developer` | AD3-2 | M |
| 23 | AD3-5 | COD tracking and daily cash totals | `backend-developer`, `developer` | AD3-2 | M |
| 24 | AD3-6 | Message templates with click-to-send links | `developer` | AD3-2 | S |
| 25 | AD3-7 | Returns queue with the policy rules, and warranty claims | `backend-developer`, `developer` | AD3-3 | L |
| 26 | AD3-8 | Manual order entry; edit before shipping | `backend-developer`, `developer` | AD3-3 | M |
| 27 | AD3-9 | Backend review of AD3 (money, stock, permissions) | `code-reviewer` | AD3-8 | S |
| 28 | AD4-1 | Customer directory, profile, notes, tags | `backend-developer`, `developer` | AD3-2 | M |
| 29 | AD4-2 | Account help, block with reason and order-time warning | `backend-developer`, `developer` | AD4-1 | M |
| 30 | AD4-3 | Data requests: export and delete or anonymise | `backend-developer` | AD4-1 | M |
| 31 | AD5-1 | Today inbox and the strip | `backend-developer`, `developer` | AD3, AD2 | L |
| 32 | AD5-2 | Sales and product reports with Recharts and table alternatives (`dataviz` skill) | `developer` | AD5-1 | M |
| 33 | AD5-3 | Search insight counter and panel | `backend-developer`, `developer` | AD5-1 | S |
| 34 | AD6-1 | Settings store with history; delivery, payment, shop details screens | `backend-developer`, `developer` | AD1 | M |
| 35 | AD6-2 | Move `POLICY` from code to settings; storefront reads it; tests that every page shows one set of numbers | `backend-developer`, `developer` | AD6-1 | M |
| 36 | AD6-3 | Announcement bar, homepage picks, policy page editor with history | `developer` | AD6-2 | M |
| 37 | AD6-4 | Audit log viewer and export | `developer` | AD1-2 | S |
| 38 | AD7-1 | Cron jobs with fixed-clock tests | `backend-developer` | AD3, AD6 | M |
| 39 | AD7-2 | Email notifications and the daily summary (per D3) | `backend-developer` | AD7-1, D3 | M |
| 40 | AD7-3 | New-order alert by polling, tab badge | `developer` | AD3-2 | S |
| 41 | AD7-4 | Barcode scan to pack | `developer` | AD3-4 | M |
| 42 | AD7-5 | AI assist, only if approved (D7) | `backend-developer`, `developer` | AD2, D7 | L |
| 43 | AD8-1 | Review gate: `code-reviewer` and `ux-reviewer` side by side, fixes by the builder, then `qa-tester` at 320, 375, 768, 1280 and 1920 px, light and dark, every role, axe, keyboard, no console errors | review agents | AD7 | M |
| 44 | AD8-2 | Owner approves: commits, PR, database backup, remote migrations, secrets, deploy and smoke test | owner, `devops` | AD8-1 | S |

Small follow-ups picked up when their area is next touched: Nepali labels (AD-X10), coupons (AD-X7), reviews moderation (AD-X8), courier APIs (AD-O9), wallet payment screens (AD-O14).

## 10. Owner decisions

All answered on 2026-12-21: D1 as written; D2 to D13 accept the recommendation in the right-hand column.

| # | Decision | Recommendation |
| --- | --- | --- |
| D1 | Roles | **Decided 2026-12-21: customer and admin.** A helper role can be added later with one migration |
| D2 | Orders schema ownership | **Decided 2026-12-21: yes.** The checkout milestone creates `orders`, `order_items`, `order_events`, `payments`; the admin plan reviews that schema before it is merged, so both sides fit |
| D3 | Email provider for alerts and the daily summary | **Decided 2026-12-21: yes.** Start with in-app alerts and click-to-send WhatsApp, Viber and SMS links (no cost, no account). Add email through one provider later; it needs an account and a secret |
| D4 | R2 bucket for product photos | **Decided 2026-12-21: yes.** Yes: bytes never go in D1. Create `jwerols-files` (production) and a demo bucket; free tier is likely enough, confirm on the Cloudflare plan |
| D5 | Courier | **Decided 2026-12-21: yes.** Manual handoff sheet first; no courier API until the partner is chosen and its rules checked |
| D6 | Variants (size, metal) | **Decided 2026-12-22: not now.** Products get optional text fields (such as size and metal) instead of variants with their own SKU, price and stock. Build variants (AD2-8) only if more than a few products turn out to need them; that would change stock, cart and orders, so decide before checkout is built |
| D7 | AI assist | **Decided 2026-12-21: yes.** Opt-in, last, proposals only, from owner-typed facts, labelled as AI; needs an API key and a spend limit |
| D8 | Demo orders and customers | **Decided 2026-12-21: yes.** Demo and local only, clearly synthetic customers (`@demo.test`) attached to real catalogue products. This stretches the "never invented" seed rule (WORKFLOW §9), so it needs your explicit OK |
| D9 | When stock decreases | **Decided 2026-12-21: yes.** When the order is placed, restocked on cancel. Safest against overselling for a small shop |
| D10 | Refunds | **Decided 2026-12-21: yes.** Admin records a refund and its reason; the money moves outside the app (cash, wallet app). No payment provider refund API at launch |
| D11 | Where the admin lives | **Decided 2026-12-21: yes.** `/admin` inside the same Worker and shell: one deploy, same sign-in. A separate subdomain only if you want it hidden from the public site's bundle (lazy loading already keeps its code out) |
| D12 | Admin account protection | **Decided 2026-12-21: yes.** Admins sign in with Google, or a TOTP second factor built with WebCrypto (no dependency); session 12 hours; re-check password before export and role change |
| D13 | Extra security review after AD1 and AD3 | **Decided 2026-12-21: yes.** Yes: both touch permissions, money and stock, so a mid-way `code-reviewer` and `security-review` pass is cheaper than finding problems at the end |

Still open from the storefront brief, and needed here: the outside-valley delivery fee rule (flat or quoted per order) and warranty claim details (which Instagram accounts, what proof). AD-S2 and AD-O11 wait on them.

## 11. Risks

| Risk | Handling |
| --- | --- |
| Admin work starts before checkout and orders exist | AD1 and AD2 are independent of orders; AD3 starts only after the AD3-1 checkpoint |
| Two plans design the orders tables differently | D2: one schema, reviewed by both sides before merge |
| Policy numbers drift between pages (competitor failure in `docs/research`) | AD-S4 makes settings the only source, with a test |
| Seed or demo data looks invented | D8; real catalogue content, synthetic customers flagged and never in production |
| Scope too large for the owner to benefit early | Milestones ship in value order: products first (AD2), orders next, the rest after; the owner can stop after any milestone with something useful |
| Parallel build agents collide | One build agent at a time (WORKFLOW §10) |
| Claims in AI or product copy that the owner hasn't confirmed | AI drafts only from owner-typed facts; no material claims until confirmed (brief §5) |
| Heavy libraries or new dependencies | None planned: Recharts is installed; CSV, barcode scan, print and TOTP use platform features. Any addition needs the owner's OK |

## 12. Not in scope

Marketplace and multi-vendor features, accounting and tax filing, payroll, warehouse management across several locations, a native mobile app, courier API integrations and wallet payment screens (until chosen and approved), live chat, and anything in `docs/PRE_LAUNCH_COMPLIANCE_CHECKLIST.md`, `docs/SEO_AND_DISCOVERABILITY.md` or `docs/BROWSER_EXTENSION.md` until the owner says production is ending or a public launch is near. The admin only keeps the data those later steps will need (consent records, deletion tools, audit trail).

## 13. Next steps (each needs the owner's OK)

1. Done: owner approved the plan and answered D1 to D13.
2. Done: `ROADMAP.md` and `GUIDE.md` updated.
3. `credits-optimizer` writes a cost plan for AD1 and AD2; `product-designer` starts AD0-2.
4. `backend-developer` builds AD1 on `dksk/feat/admin-foundation`, one commit per task.

## Sources read for this plan

`CLAUDE.md`, `docs/GUIDE.md`, `docs/ROADMAP.md`, `docs/WORKFLOW.md`, `docs/SECURITY.md`, `docs/DESIGN_SYSTEM.md` (§1, §7, §8 to §14, §22, §23), `docs/BACKEND_CLOUDFLARE.md` (seeds, R2, KV vs D1, cron, env), `docs/AI_FEATURES.md` (principles, models, cost), `docs/TESTING.md` (server checklist), `docs/ENV_AND_SECRETS.md`, `docs/PRE_LAUNCH_COMPLIANCE_CHECKLIST.md` (data handling, honest design), `docs/design/storefront-brief.md`, `docs/research/2026-12-12-nepal-competitors.md`, `.claude/agents/project-manager.md`, and the code: `migrations/0001` to `0005`, `shared/api.ts`, `worker/index.ts`, `worker/auth.ts`, `worker/env.d.ts`, `src/lib/route.ts`, `src/lib/nav.ts`, `wrangler.jsonc`, `package.json`. Not read in full: `DESIGN_INSPIRATION.md`, `DEPLOY_AND_CI.md`, `GRAPHIFY.md`, `CLAUDE_PLUGINS.md`, `SEO_AND_DISCOVERABILITY.md`, `BROWSER_EXTENSION.md` (not relevant to this plan, or gated by the owner).

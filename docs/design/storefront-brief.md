# Storefront: brief and user flow (draft for owner approval)

Follows `.claude/agents/product-designer.md` ("Product thinking": brief, flow, now vs later, open questions) and `docs/DESIGN_SYSTEM.md`. Evidence: `docs/research/2026-12-12-nepal-competitors.md` and `docs/research/2026-12-12-ana-luisa.md`. Nothing here is built yet; no changes to `ROADMAP.md` or `GUIDE.md` until the owner approves.

## 1. Brief

| | |
| --- | --- |
| Who | Shoppers in Nepal (phone first) buying jewellery and fashion accessories for themselves or as gifts. The owner runs one shop, not a marketplace. |
| Job | Find a piece they like, trust it, order it (often cash on delivery) and know when it arrives. |
| Pain today | Competitor sites contradict themselves on returns and refunds, hide delivery fees, have thin product pages and rely on JavaScript that search engines can't read. |
| Success signals | A first-time visitor on a phone gets from the homepage to a placed guest order in under 2 minutes; every policy number appears once and matches everywhere; product and category pages are readable by search engines. |

## 2. Look and feel (our own, not a copy)

Premium, minimal, product photography first, generous whitespace, one portrait image ratio (4:5) across cards and tiles. Colour, logo and fonts are placeholders until the owner decides (`{{BRAND_COLOR}}`, `{{LOGO}}`, `{{FONT}}`); we use theme tokens only. The design system's rules still apply: buttons with 10 px corners and never pills, WCAG 2.2 AA, light and dark, reduced motion respected, honest copy (no fake urgency, no countdowns). Note for the owner: `DESIGN_SYSTEM.md` §1.1 says "a serious web app, not a marketing site"; a public shop needs a bit more visual warmth, so any hero image or expressive effect is an owner opt-in per surface (`DESIGN_INSPIRATION.md`).

## 3. User flow (guest first)

Home → category or search → product list (filters, sort) → product page (choose variant) → add to cart → cart drawer (delivery fee, free-delivery progress) → checkout as guest (phone, address, delivery, payment) → order confirmation → order tracking by order number and phone.

## 4. Scope

| Now (MVP, P0) | Later (P1/P2, owner decides) |
| --- | --- |
| Announcement bar, header with search and cart, footer | Wishlist, customer accounts and saved addresses |
| Homepage: hero, 5 or 6 category tiles, bestsellers, new arrivals, short brand note, newsletter | Reviews with star rating (shown only once real reviews exist) |
| Category pages: subcategory chips, filters (price, colour, availability, plus material and size only where the product has them), sort (newest, popular, price both ways), numbered pages | Recently viewed, related-products tuning, gift wrapping |
| Product page: gallery, price and discount, variants, stock, quantity, details and care tabs, delivery and returns lines, warranty line, FAQ, related products | Nepali language switch |
| Cart drawer, guest checkout, cash on delivery, order confirmation | Online payments (eSewa, Khalti, ConnectIPS, Fonepay), each only after provider rules are checked and the owner approves |
| One policy hub: delivery, returns, warranty, with one set of numbers | Coupons, abandoned-cart emails, pre-rendering for search at scale |

Not in scope: marketplace and seller features, memberships, countdown banners, mega-menus with 100+ links.

## 5. Copy and claims

No material claims (tarnish-free, hypoallergenic, "pure silver") until the owner confirms them; product descriptions state only what the owner provides. The warranty is shown as "Warranty" with its length and what it covers once the owner supplies them.

## 6. Owner decisions (answered 2026-12-12)

| Topic | Decision |
| --- | --- |
| Shop name | JWEROLS |
| Brand colour | Matte black (needs a contrast check in light and dark mode, M0-2) |
| Logo | None yet: a plain text wordmark "JWEROLS" until a logo exists |
| Delivery inside the valley | NPR 100 |
| Delivery outside the valley | Offered through a logistics partner; fee not known yet; prepaid only (eSewa or Khalti) |
| Free delivery | None |
| Cash on delivery | Inside Kathmandu Valley only |
| Returns | 7 days after delivery. Only earrings are non-returnable (hygiene). We pay return shipping only for manufacturing defects. |
| Payments | Cash on delivery first; eSewa and Khalti next. Outside the valley, only eSewa and Khalti. |
| Search | A search box is in the MVP |
| Warranty | 1 year from purchase, only for products priced over NPR 500. Covers breakage and manufacturing faults. Claim by messaging the shop on Instagram or its social pages. |

Consequence: eSewa and Khalti come after COD, so the first release serves Kathmandu Valley with COD. Outside-valley ordering opens when a wallet payment is live and checks the address: outside the valley, COD isn't offered. Payment status is always confirmed on the server through the provider, never trusted from the browser (`docs/SECURITY.md`).

## Assets

| Asset | Where | Note |
| --- | --- | --- |
| Hero background video | `public/media/hero.mp4`, poster `public/media/hero-poster.jpg` | Supplied by the owner, who stated on 2026-12-12 that they have the right to use it. It appears to be a BlueStone commercial, so confirm the licence before the site goes live. The web copy is the original trimmed to 54 s (BlueStone end card removed), 720p, no sound, 5 MB; the original file stays in `vite-app/src/assets`. Plays on arrival and loops; still image only with reduced motion or Data Saver; a Pause button is always shown. |

## 7. Still open

1. Outside-valley delivery fee: a flat rate, or quoted per order by the logistics partner? Checkout needs one rule to show a total before payment.
2. Warranty claim: should the policy page link to specific Instagram and social accounts (names needed), and what proof is needed (photo and order number)?
3. Contrast: matte black as the brand colour on a dark theme needs a lighter tint for text and focus rings (M0-2 measures this).

## 8. Next steps (each needs the owner's OK)

1. Owner approves or edits this brief.
2. `project-manager` adds it to `GUIDE.md` as Planned and breaks it into milestones in `ROADMAP.md`.
3. `product-designer` produces the screen designs for the homepage first; then `developer` builds one task at a time, each ending with code review, UX review and QA.

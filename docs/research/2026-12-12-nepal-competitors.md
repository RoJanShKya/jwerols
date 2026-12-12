# Research: Nepal market competitors (round 1 of 2)

Method: `docs/RESEARCH.md`. Public pages only, fetched as static HTML on 2026-12-12; no sign-up, no personal data. Round 2 (international: Mejuri, Pandora, Lovisa, Accessorize, Ana Luisa, Etsy) is not done yet.

## 1. Scope

| | |
| --- | --- |
| Feature or flow | Single-store online shop for jewellery, fashion and lifestyle accessories, Nepal first |
| Who uses it and the job | Shopper in Nepal: find a piece, trust it, pay (often by cash on delivery) and receive it |
| The decision this informs | Which storefront, checkout, payment and policy patterns the MVP needs |
| Products looked at | Colour Nepal, Maithra, Aadima Nepal, Daraz Nepal |
| Time box | One agent run per site |

## 2. What was and wasn't seen (read this first)

Most pages are JavaScript-rendered, so static fetches often returned empty shells. Nothing below is guessed; gaps are marked.

| Site | Seen | Not seen |
| --- | --- | --- |
| Colour Nepal (multi-seller) | Homepage text, policy, payment and FAQ pages | Product page, listings, cart, checkout |
| Maithra (multi-seller) | Homepage, one category, one product, shipping and refund policies | Checkout, filters, reviews with content |
| Aadima Nepal (single store, sport and fashion) | Homepage, full listing facets, shipping and refund policies | Product page (HTTP 429), checkout |
| Daraz Nepal (marketplace) | Homepage, one product page, payment and returns pages | Listings, cart (login wall), help articles |

Visual identity (colours, type, imagery, mobile layout) could not be read from text on any site; it needs a browser pass or round 2.

## 3. Pattern table

| Pattern | Seen in | Fits us? | Why |
| --- | --- | --- | --- |
| Trust strip near the top: free-delivery threshold, returns, COD, support | Colour Nepal, Maithra, Aadima | Yes | Trust before the first click; §3 peak-end and honest copy |
| Announcement bar for COD and returns | Aadima | Yes | Answers the top Nepal buyer worry on every page |
| Payment strip with local rails (COD, eSewa, ConnectIPS; Khalti/Fonepay where offered) | Colour Nepal, Aadima, Daraz | Yes, only methods we really verify | Shoppers expect local wallets; unverified logos are a trust risk |
| Delivery estimate and fee near Add to Cart, with a location choice | Daraz, Maithra | Yes | Removes the first question before purchase |
| Shipping cut-off times in plain words (e.g. order before 11 AM) | Aadima | Yes | Sets a clear expectation at no build cost |
| Rich facets with counts and Clear all | Aadima | Yes, trimmed to material, colour, size, price, availability | Hick: only filters the catalogue can really use |
| Sort: latest, price both ways, best sellers | Maithra, Aadima | Yes | Matches the brief |
| Price-band chips on the homepage | Colour Nepal | Yes | Fast entry for a small catalogue |
| Stock-left message and quantity stepper | Maithra | Yes | Honest scarcity only when true |
| One numbered policy page for returns, refunds and shipping | Aadima | Yes | Their best-documented policy |
| EN / Nepali language switch | Maithra, Daraz | Later | Useful; not needed to launch |
| Flash-sale countdowns, sold counts, "N+ sold" | Daraz, Aadima | Rarely | Fake urgency is a dark pattern; use only for real events |
| Mega-menus with 150+ links, brand tile grids, seller badges, per-listing seller chat | Maithra, Aadima, Daraz | No | Marketplace patterns; we are one store |
| Login before cart | Daraz | No | Brief requires guest checkout |

## 4. Problems to avoid (observed)

- Return and refund figures that disagree between pages (Colour Nepal: 14 days vs "request within 3 days"; refund 2 vs 7 to 15 days. Maithra: "no questions asked" vs excludes change of mind). One policy, one set of numbers.
- Payment lists that differ between pages, or logos for methods not confirmed at checkout.
- Delivery fees and areas not stated (Colour Nepal, Aadima).
- Thin product pages: one-line description, auto-filled details, "Brand: No" (Maithra); wrongly categorised items.
- Content that exists only after JavaScript runs (Colour Nepal, Daraz listings): bad for search and first paint. This starter is a single-page app, so product pages need a server-rendered or pre-rendered answer (see `docs/SEO_AND_DISCOVERABILITY.md`).

## 5. Recommendations (ranked)

| # | Do | Borrows from | Solves | Size |
| --- | --- | --- | --- | --- |
| 1 | One policy hub with a single set of numbers (delivery, returns, refunds, COD limit) | Aadima, anti-example Colour Nepal | Trust, support load | S |
| 2 | Trust strip and announcement bar (delivery threshold, returns, COD) | Maithra, Aadima | Early trust | S |
| 3 | Product page: gallery, material and size details, delivery estimate and fee, return line, stock, Add to Cart, Save | Daraz, Maithra | Purchase confidence | M |
| 4 | Listing with only data-backed facets, counts, Clear all, sort | Aadima | Findability | M |
| 5 | Checkout: guest first, COD plus one or two verified wallets (eSewa, Khalti or ConnectIPS), fee shown before pay | Colour Nepal, Aadima | Conversion | L |
| 6 | Pre-render or server-render public product and category pages | Anti-example Colour Nepal, Daraz | Being found | M |

**Quick wins** (candidate tasks for `project-manager`): rec 1, 2. **Bigger bets**: rec 3 to 6.

## 6. Open questions for the owner

1. Which payment methods will you actually onboard first (COD only, plus eSewa, Khalti, ConnectIPS, Fonepay)? Merchant onboarding rules must be checked with each provider before we promise any.
2. Free-delivery threshold, delivery charge rules and a COD limit (competitors use about NPR 1,000 to 1,499 and caps near NPR 20,000).
3. Return window you can honour for jewellery (competitors: 7 to 14 days) and what is non-returnable (earrings for hygiene, sale items).
4. Is a Nepali language switch needed at launch?
5. Do you want a browser-based visual pass of these four sites for colours, type and mobile layout, or only round 2?

## 7. Not copied

Brands, wording, images and layouts are not reused; patterns above are described in our own words (`RESEARCH.md` §4).

## 8. Sources (all checked 2026-12-12)

| Product | URLs |
| --- | --- |
| Colour Nepal | colournepal.com (home, /categories, /cart, /shipping-and-returns, /payment-options, /faqs; listing pages were empty shells) |
| Maithra | maithra.shop (home, /categories/clothing, one product page, /cart, /how-it-works, /shipping-policy, /refund-policy) |
| Aadima Nepal | aadimanepal.com (home, /collections/all, /cart, /policies/shipping-policy, /policies/refund-policy; a product page returned 429) |
| Daraz Nepal | daraz.com.np (home, one product page, catalog and category shells, payment and returns pages; cart redirected to login) |

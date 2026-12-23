// Content for the shop front. Policy facts are the owner's decisions
// (docs/design/storefront-brief.md §6). Categories follow the brief. Products
// are labelled placeholders: no invented names, prices or materials.

export const SHOP_FACTS = {
  announcement:
    "Delivery NPR 100 inside Kathmandu Valley · Cash on delivery in the valley",
  delivery: "Delivery is NPR 100 inside Kathmandu Valley.",
  policies: [
    {
      title: "Delivery and payment",
      lines: [
        "NPR 100 inside Kathmandu Valley",
        "Cash on delivery inside the valley",
        "Outside the valley: once online payment is added",
        "eSewa and Khalti: planned",
      ],
    },
    {
      title: "Returns",
      lines: [
        "7 days after delivery",
        "Earrings cannot be returned",
        "We pay return shipping for manufacturing defects",
      ],
    },
    {
      title: "Warranty",
      lines: [
        "1 year from purchase, on items over NPR 500",
        "Covers breakage and manufacturing faults",
        "Claim by messaging us on social media",
      ],
    },
  ],
} as const

// The three promises shown under the hero. Same facts as SHOP_FACTS.
export const PROMISES = [
  {
    icon: "delivery",
    title: "Delivery NPR 100",
    text: "Inside Kathmandu Valley, pay on delivery.",
  },
  {
    icon: "returns",
    title: "7-day returns",
    text: "Earrings cannot be returned.",
  },
  {
    icon: "warranty",
    title: "1-year warranty",
    text: "On items over NPR 500.",
  },
] as const

// Anchors on the home page.
export const SECTION_LINKS = [
  { id: "categories", label: "Categories" },
  { id: "about", label: "About" },
] as const

// Starting points in the search box before anything is typed. Picked from the
// shop's brief, not counted from searches (there are no search statistics
// yet): swap in real numbers once the shop has them.
export const POPULAR_SEARCHES = [
  "Rings",
  "Earrings",
  "Necklaces",
  "Bracelets",
  "Anklets",
  "Silver",
  "Gold",
] as const

// The tiles on the home page; each links to /shop/<slug>.
export const CATEGORIES = [
  { name: "Earrings", slug: "earrings" },
  { name: "Necklaces", slug: "necklaces" },
  { name: "Rings", slug: "rings" },
  { name: "Bracelets", slug: "bracelets" },
  { name: "Anklets", slug: "anklets" },
  { name: "Accessories", slug: "accessories" },
] as const

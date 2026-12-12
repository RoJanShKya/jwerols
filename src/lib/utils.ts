import { createCn } from "cn/config"

// `cn` (clsx + tailwind-merge in one) taught this app's custom type scale
// from src/index.css. Without it, `text-meta text-muted-foreground` looks
// like two colours and the size is dropped.
export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [{ text: ["meta", "reading", "doc"] }],
    },
  },
})

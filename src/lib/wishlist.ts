import type { ProductCard, WishlistResponse } from "@shared/api"

import { del, get, post } from "@/lib/api"
import { announce } from "@/lib/announce"
import { notify, notifyError } from "@/lib/notify"
import { peekResource, setResource, updateResource } from "@/lib/resource"

// The signed-in person's wishlist. One cached list is shared by every heart
// button and the wishlist page, so they always agree. A change shows at once
// and is sent to the server behind it; if the server refuses, it is undone
// and the person is told.

export const WISHLIST = "/api/account/wishlist"

const without = (products: ProductCard[], id: string) =>
  products.filter((product) => product.id !== id)

function put(product: ProductCard) {
  updateResource<WishlistResponse>(WISHLIST, ({ products }) => ({
    products: [product, ...without(products, product.id)],
  }))
}

function take(id: string) {
  updateResource<WishlistResponse>(WISHLIST, ({ products }) => ({
    products: without(products, id),
  }))
}

// The cached list, fetched first when a tap arrives before it has loaded.
async function currentList() {
  const cached = peekResource<WishlistResponse>(WISHLIST)
  if (cached) return cached
  try {
    const fresh = await get<WishlistResponse>(WISHLIST)
    // Another tap may have filled the cache while this was loading.
    const filled = peekResource<WishlistResponse>(WISHLIST)
    if (filled) return filled
    setResource(WISHLIST, fresh)
    return fresh
  } catch (error) {
    notifyError("Couldn't load your wishlist", error)
    return null
  }
}

export async function setSaved(product: ProductCard, saved: boolean) {
  const current = await currentList()
  if (!current) return
  if (current.products.some((item) => item.id === product.id) === saved) return

  if (saved) {
    put(product)
    announce("Saved to wishlist")
  } else {
    take(product.id)
    notify("Removed from wishlist", {
      action: { label: "Undo", onClick: () => void setSaved(product, true) },
    })
  }
  try {
    if (saved) await post(WISHLIST, { productId: product.id })
    else await del(`${WISHLIST}/${product.id}`)
  } catch (error) {
    if (saved) take(product.id)
    else put(product)
    notifyError(
      saved ? "Couldn't save to wishlist" : "Couldn't remove from wishlist",
      error
    )
  }
}

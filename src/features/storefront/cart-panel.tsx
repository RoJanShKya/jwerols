import { Minus, Plus, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { buttonVariants } from "@/components/ui/button-variants"
import { AnimatedPrice } from "@/features/storefront/animated-price"
import { ImagePlaceholder } from "@/features/storefront/image-placeholder"
import {
  closeCart,
  removeFromCart,
  setQuantity,
  undoRemove,
  useCart,
  useRemoved,
  type CartLine,
} from "@/lib/cart"
import { formatNpr } from "@/lib/catalogue"
import { onLinkClick } from "@/lib/route"
import { cn } from "@/lib/utils"

// The cart panel when something is in it: each piece with its quantity, the
// subtotal, and a plain note that ordering is not open yet (there is no
// checkout, so nothing here pretends to place an order).

const STEP = "size-11 md:size-8"

function remove(line: CartLine) {
  removeFromCart(line.productId)
}

// Shown after a removal, inside the panel (a toast would sit behind it).
export function RemovedNotice() {
  const removed = useRemoved()
  if (!removed) return null
  return (
    <div
      role="status"
      className="mx-4 flex min-h-11 items-center justify-between gap-3 rounded-xl bg-secondary px-4 py-2 text-sm"
    >
      <span className="min-w-0">
        Removed <span className="font-medium">{removed.line.name}</span>
      </span>
      <Button
        variant="outline"
        size="sm"
        className="min-h-11 shrink-0 md:min-h-8"
        onClick={undoRemove}
      >
        Undo
      </Button>
    </div>
  )
}

function Line({ line }: { line: CartLine }) {
  const href = `/product/${line.slug}`
  const atMax = line.quantity >= line.max
  return (
    <li className="flex gap-3 py-4">
      <a
        href={href}
        onClick={(event) => {
          onLinkClick(event)
          closeCart()
        }}
        tabIndex={-1}
        aria-hidden="true"
        className="w-16 shrink-0"
      >
        {line.imageUrl ? (
          <img
            src={line.imageUrl}
            alt=""
            className="aspect-[4/5] w-full rounded-lg bg-muted object-cover"
          />
        ) : (
          <ImagePlaceholder className="rounded-lg [&_svg]:size-5" />
        )}
      </a>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <a
              href={href}
              onClick={(event) => {
                onLinkClick(event)
                closeCart()
              }}
              className="rounded-sm text-sm font-medium outline-none hover:text-primary-ink focus-visible:ring-3 focus-visible:ring-ring"
            >
              {line.name}
            </a>
            <p className="mt-0.5 text-meta text-muted-foreground tabular-nums">
              {formatNpr(line.unitPrice)}
              {line.wasPrice !== null && (
                <>
                  {" "}
                  <s>
                    <span className="sr-only">Was </span>
                    {formatNpr(line.wasPrice)}
                  </s>
                </>
              )}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className={cn(STEP, "-mt-2 -mr-2 shrink-0")}
            aria-label={`Remove ${line.name} from cart`}
            onClick={() => remove(line)}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <div
            role="group"
            aria-label={`Quantity of ${line.name}`}
            className="flex items-center gap-1"
          >
            <Button
              variant="outline"
              size="icon"
              className={STEP}
              aria-label={
                line.quantity === 1
                  ? `Remove ${line.name} from cart`
                  : `One fewer ${line.name}`
              }
              onClick={() =>
                line.quantity === 1
                  ? remove(line)
                  : setQuantity(line.productId, line.quantity - 1)
              }
            >
              <Minus aria-hidden="true" />
            </Button>
            <span
              role="status"
              aria-label={`${line.quantity} in cart`}
              className="min-w-8 text-center text-sm tabular-nums"
            >
              {line.quantity}
            </span>
            <Button
              variant="outline"
              size="icon"
              className={STEP}
              aria-label={`One more ${line.name}`}
              disabled={atMax}
              onClick={() => setQuantity(line.productId, line.quantity + 1)}
            >
              <Plus aria-hidden="true" />
            </Button>
          </div>
          <p className="ml-auto shrink-0 text-sm font-medium whitespace-nowrap tabular-nums">
            <AnimatedPrice value={line.unitPrice * line.quantity} />
          </p>
        </div>
        {atMax && (
          <p className="text-meta text-muted-foreground">
            That is the most you can add of this piece.
          </p>
        )}
      </div>
    </li>
  )
}

export function CartPanel() {
  const { lines, count, subtotal } = useCart()
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-4">
        <ul aria-label="Items in your cart" className="divide-y">
          {lines.map((line) => (
            <Line key={line.productId} line={line} />
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-3 border-t px-4 py-4">
        <p className="flex items-baseline justify-between text-sm">
          <span className="font-medium">
            Subtotal ({count} {count === 1 ? "item" : "items"})
          </span>
          <span className="text-base font-medium tabular-nums">
            <AnimatedPrice value={subtotal} />
          </span>
        </p>
        <p className="text-meta text-muted-foreground">
          Online ordering isn't open yet, so you can't place this order. Your
          cart is kept on this device.
        </p>
        <a
          href="/shop"
          onClick={(event) => {
            onLinkClick(event)
            closeCart()
          }}
          className={buttonVariants({
            variant: "outline",
            className: "min-h-11 md:min-h-9",
          })}
        >
          Continue shopping
        </a>
      </div>
    </>
  )
}

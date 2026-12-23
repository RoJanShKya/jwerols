import { formatNpr } from "@/lib/catalogue"
import { useCountUp } from "@/lib/count-up"

// A price that counts to its new amount. Screen readers get the final amount
// once, not every step on the way.
export function AnimatedPrice({ value }: { value: number }) {
  const shown = useCountUp(value)
  return (
    <>
      <span aria-hidden="true">{formatNpr(shown)}</span>
      <span className="sr-only">{formatNpr(value)}</span>
    </>
  )
}

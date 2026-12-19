import { isValidElement } from "react"
import type * as React from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { useRender } from "@base-ui/react/use-render"
import { type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button-variants"

type ButtonProps = ButtonPrimitive.Props & VariantProps<typeof buttonVariants>

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size, className }))
  // A link styled as a button (`render={<a href=… />}`) stays a link for
  // screen readers: Base UI's Button would add role="button" to it.
  if (isValidElement(props.render) && props.render.type === "a") {
    return <ButtonLink {...props} className={classes} />
  }
  return <ButtonPrimitive data-slot="button" className={classes} {...props} />
}

function ButtonLink({
  render,
  className,
  ...props
}: Omit<ButtonProps, "className" | "variant" | "size"> & {
  className: string
}) {
  // nativeButton only matters to Base UI's Button; keep it off the <a>.
  const rest: Record<string, unknown> = { ...props }
  delete rest.nativeButton
  return useRender({
    render: render as React.ReactElement,
    props: { "data-slot": "button", className, ...rest },
  })
}

export { Button }

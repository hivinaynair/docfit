import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

/**
 * Docfit button. Variants map 1:1 to the design system's df-btn classes:
 * primary (cobalt, one per screen), secondary (white + strong border),
 * dark (navy, destructive confirm), ghost, dashed ("Add a match").
 * Sizes: default 48px, md 42px (file card actions), sm 34px, icon 40px.
 */
const buttonVariants = cva(
  "df-btn justify-center disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "df-btn--primary",
        secondary: "df-btn--secondary",
        dark: "df-btn--dark",
        ghost: "df-btn--ghost",
        dashed: "df-btn--dashed",
      },
      size: {
        default: "",
        md: "h-[42px] px-4 rounded-[12px] text-[15px]",
        sm: "df-btn--sm",
        icon: "df-icon-btn p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "primary",
  size = "default",
  asChild = false,
  type = "button",
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
}

/** Square icon-only button (df-icon-btn). Always pass an aria-label. */
function IconButton({
  className,
  type = "button",
  ...props
}: React.ComponentProps<"button">) {
  return <button type={type} className={cn("df-icon-btn", className)} {...props} />
}

/** Underlined text button (df-ul), e.g. "View rows", "It's fine". */
function TextButton({
  className,
  type = "button",
  ...props
}: React.ComponentProps<"button">) {
  return <button type={type} className={cn("df-ul", className)} {...props} />
}

export { Button, IconButton, TextButton, buttonVariants }

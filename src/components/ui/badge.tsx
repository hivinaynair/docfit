import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/**
 * Badges from the design system.
 * - pill / dark: 24px rounded meta tags (df-pill) e.g. "Empty", "Suggested".
 * - ok / warn / error: 24px round status marks (df-badge) in match rows.
 */
const badgeVariants = cva("", {
  variants: {
    variant: {
      pill: "df-pill",
      dark: "df-pill df-pill--dark",
      suggested:
        "inline-flex h-6 items-center rounded-full bg-white px-2.5 text-[12px] leading-4 font-semibold tracking-[0.02em] text-cobalt-deep",
      ok: "df-badge bg-lime-tint text-leaf",
      warn: "df-badge df-badge--warn text-[13px] font-bold",
      error: "df-badge df-badge--error text-[14px] font-bold",
    },
  },
  defaultVariants: { variant: "pill" },
})

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }

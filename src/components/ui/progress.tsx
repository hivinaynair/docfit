"use client"

import * as React from "react"
import { cn } from "cn"
import { Progress as ProgressPrimitive } from "radix-ui"

/** Gradient progress bar (df-progress): 10px, lime → peach → cobalt fill. */
function Progress({
  className,
  fillClassName,
  value,
  max = 100,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & { fillClassName?: string }) {
  const pct = Math.max(0, Math.min(100, ((value ?? 0) / (max || 1)) * 100))
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      max={max}
      className={cn("df-progress max-w-none", className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn("df-progress__fill", fillClassName)}
        style={{ width: `${pct}%` }}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }

import * as React from "react"
import { cn } from "cn"

/** Text input (df-input): 40px, radius 10, border-input, cobalt focus. */
function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn("df-input w-full placeholder:text-text-muted", className)}
      {...props}
    />
  )
}

export { Input }

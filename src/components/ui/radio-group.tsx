"use client"

import * as React from "react"
import { cn } from "cn"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"
import { Check } from "lucide-react"

function RadioGroup({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="radio-group"
      className={cn("flex flex-col gap-2.5", className)}
      {...props}
    />
  )
}

/** Round radio mark used inside option cards: empty ring, or cobalt with a tick. */
function RadioMark() {
  return (
    <span aria-hidden className="df-radio">
      <RadioGroupPrimitive.Indicator asChild>
        <Check size={12} strokeWidth={3} />
      </RadioGroupPrimitive.Indicator>
    </span>
  )
}

/**
 * A whole-row radio option card (df-option): sheet picker, header row,
 * export format. Selected = cobalt inset ring + cobalt-subtle fill.
 */
function RadioOption({
  className,
  children,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-option"
      className={cn("df-option text-left", className)}
      {...props}
    >
      {children}
    </RadioGroupPrimitive.Item>
  )
}

/** Plain small radio (18px, accent cobalt), e.g. join separator. */
function RadioGroupItem({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        "inline-flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-border-input bg-white data-[state=checked]:border-cobalt",
        className
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator className="block size-2.5 rounded-full bg-cobalt" />
    </RadioGroupPrimitive.Item>
  )
}

export { RadioGroup, RadioGroupItem, RadioOption, RadioMark }

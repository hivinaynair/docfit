"use client"

import * as React from "react"

type FocusHandler = (event: Event) => void

/** The buttons that opened the popovers or menus `el` sits in, innermost first. */
function controllersOf(el: Element): HTMLElement[] {
  const found: HTMLElement[] = []
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (!node.id) continue
    const trigger = document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(node.id)}"]`)
    if (trigger) found.push(trigger)
  }
  return found
}

type Opener = { el: HTMLElement; fallbacks: HTMLElement[] }

/** Inside one of our modal dialogs (popovers also say role="dialog", and those do count as openers). */
const inDialog = (el: Element) => !!el.closest('[data-slot="dialog-content"], [data-slot="alert-dialog-content"]')

/*
 * The last thing focused outside a dialog, noted as focus moves: by the time a dialog mounts,
 * the menu it was opened from may be closed (its trigger no longer says what it controls) or
 * gone (focus back on <body>).
 */
let last: Opener | null = null
if (typeof document !== "undefined") {
  document.addEventListener(
    "focusin",
    (event) => {
      const el = event.target
      if (el instanceof HTMLElement && !inDialog(el)) last = { el, fallbacks: controllersOf(el) }
    },
    true
  )
}

/**
 * Radix only returns focus to its own `Trigger`, and our dialogs open from state instead.
 * Remember what had focus when the dialog opened and give it back on close; when that was
 * an item in a menu that has since closed, use the button that opened the menu.
 */
export function useReturnFocus(onOpenAutoFocus?: FocusHandler, onCloseAutoFocus?: FocusHandler) {
  const opener = React.useRef<Opener | null>(null)
  return {
    onOpenAutoFocus: (event: Event) => {
      const el = document.activeElement
      opener.current =
        !(el instanceof HTMLElement) || el === document.body || el === last?.el ? last : { el, fallbacks: controllersOf(el) }
      onOpenAutoFocus?.(event)
    },
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus?.(event)
      if (event.defaultPrevented) return
      // No open event when the dialog's own content took focus as it mounted (autoFocus).
      const from = opener.current ?? last
      const target = from && [from.el, ...from.fallbacks].find((el) => el.isConnected)
      opener.current = null
      if (!target) return
      event.preventDefault()
      target.focus({ preventScroll: true })
    },
  }
}

import type { CSSProperties } from "react";
import type { FontFamily, TextStyle } from "@/lib/project/types";

/**
 * What the text being edited and its formatting toolbar share. The two are drawn in different
 * places (the toolbar can't sit inside the page, which clips it), so they find each other by attribute.
 */

/** On the text being edited. */
export const EDIT_TEXT = "data-edit-text";
/** On the toolbar. */
export const EDIT_TOOLS = "data-edit-tools";
/** Sent on `document` when keyboard focus leaves the toolbar for somewhere other than the text: the edit is over. */
export const EDIT_LEAVE = "df-edit-leave";

/** Focus went to the toolbar: the text is still being edited. */
export function inEditTools(target: EventTarget | null) {
  return target instanceof Element && !!target.closest(`[${EDIT_TOOLS}]`);
}

export function isEditText(target: EventTarget | null) {
  return target instanceof Element && !!target.closest(`[${EDIT_TEXT}]`);
}

/** Alt+F10 in the text: on to the toolbar (the usual key for an editor's toolbar). */
export function isToolbarKey(e: { altKey: boolean; key: string }) {
  return e.altKey && e.key === "F10";
}

export function focusEditTools() {
  const bar = document.querySelector<HTMLElement>(`[${EDIT_TOOLS}]`);
  (bar?.querySelector<HTMLElement>('[tabindex="0"]') ?? bar?.querySelector<HTMLElement>("button:not(:disabled)"))?.focus();
}

/** Back to the text, caret at the end. */
export function focusEditText() {
  const el = document.querySelector<HTMLElement>(`[${EDIT_TEXT}]`);
  if (!el) return;
  el.focus({ preventScroll: true });
  if (el.isContentEditable) {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }
}

const GENERIC: Record<FontFamily, string> = {
  Arial: "sans-serif",
  "Times New Roman": "serif",
  Calibri: "sans-serif",
  Cambria: "serif",
  "Courier New": "monospace",
  "Noto Sans": "sans-serif",
  "Noto Serif": "serif",
};

/** The font where the browser has it, else one of its kind. */
export function fontStack(font: FontFamily) {
  return `"${font}", ${GENERIC[font]}`;
}

/** Underline, font and colour as CSS; nothing for what is left to the template. */
export function textLook(style: TextStyle | undefined): CSSProperties {
  return {
    textDecoration: style?.underline ? "underline" : undefined,
    fontFamily: style?.font ? fontStack(style.font) : undefined,
    color: style?.color,
  };
}

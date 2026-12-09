"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "cn";
import { FONT_FAMILIES, TEXT_COLORS, type PlaceLook, type TextStyle } from "@/lib/project/types";
import { EDIT_LEAVE, EDIT_TOOLS, focusEditText, fontStack, isEditText } from "./edit-tools";
import { AlignMark, MinusMark, PlusMark } from "./icons";

const BTN =
  "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-sm border-none bg-transparent p-0 text-[14px] leading-[normal] font-semibold text-navy hover:bg-cloud focus-visible:outline-2 focus-visible:outline-cobalt disabled:cursor-not-allowed disabled:text-text-disabled disabled:hover:bg-transparent aria-pressed:bg-cobalt-subtle aria-pressed:text-cobalt-deep";

/** A menu under the toolbar: the design system's listbox (as the column picker: radius 14, rows radius 8). */
const MENU =
  "absolute top-[calc(100%+6px)] left-0 z-[7] box-border flex flex-col gap-0.5 rounded-xl border border-border bg-white p-2 text-[14px] leading-5 font-normal text-text";
const ROW =
  "flex min-h-10 w-full cursor-pointer items-center justify-between gap-3 rounded-sm border-none bg-transparent px-3 text-left text-[14px] leading-5 whitespace-nowrap text-text outline-none hover:bg-cloud focus-visible:bg-cloud";
const ROW_ON = "bg-cobalt-subtle font-semibold text-cobalt-deep hover:bg-cobalt-subtle focus-visible:bg-cobalt-subtle";

const ALIGNS = [
  ["left", "Align left"],
  ["center", "Align centre"],
  ["right", "Align right"],
] as const;

type MenuId = "font" | "color";

function Divider() {
  return <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />;
}

/** One choice in a menu; the chosen one is semibold with a tick. */
function Row({ on, children, look, onPick }: { on: boolean; children: ReactNode; look?: React.CSSProperties; onPick: () => void }) {
  return (
    <button type="button" role="option" aria-selected={on} data-row tabIndex={-1} className={cn(ROW, on && ROW_ON)} style={look} onClick={onPick}>
      {children}
      {on && <Check size={16} strokeWidth={2.2} aria-hidden />}
    </button>
  );
}

/** Text formatting toolbar shown above a value being edited (ReviewEdit board). */
export function EditToolbar({
  textStyle: style,
  onChange,
  size,
  fontName = "Font",
  look,
  style: position,
}: {
  textStyle: TextStyle | undefined;
  onChange: (patch: TextStyle) => void;
  /** The template's own formatting of this value: what the buttons show until the teacher changes it. */
  look?: PlaceLook;
  /** The value's font size where it is known; otherwise the size step (0, +1, −1) is shown. */
  size?: number;
  /** The template's font, where it is known. */
  fontName?: string;
  /** Where it goes, when not 26px above and 4px left of the box it sits in. */
  style?: React.CSSProperties;
}) {
  const step = style?.sizeStep ?? 0;
  const align = style?.align ?? look?.align ?? "left";
  const bold = style?.bold ?? look?.bold ?? false;
  const italic = style?.italic ?? look?.italic ?? false;
  const underline = style?.underline ?? look?.underline ?? false;
  const templateFont = look?.font ?? fontName;
  const shownSize = size ?? look?.sizes?.[step + 3];
  const barRef = useRef<HTMLSpanElement>(null);
  const [menu, setMenu] = useState<MenuId | null>(null);

  // Keep focus (and the caret) in the text while the mouse uses the toolbar.
  const keep = (e: React.MouseEvent) => e.preventDefault();

  /** Close the open menu; focus goes back to its button first when it was inside (it is about to go away). */
  const closeMenu = () => {
    const bar = barRef.current;
    if (bar && menu && bar.querySelector("[data-menu]")?.contains(document.activeElement)) {
      bar.querySelector<HTMLElement>(`[data-menu-button="${menu}"]`)?.focus();
    }
    setMenu(null);
  };
  const closeRef = useRef(closeMenu);
  useEffect(() => {
    closeRef.current = closeMenu;
  });

  // While a menu is open, Esc closes it and nothing else (the text has its own Esc: stop editing),
  // and a press anywhere else closes it too.
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      closeRef.current();
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target;
      if (t instanceof Element && (t.closest("[data-menu]") || t.closest("[data-menu-button]"))) return;
      closeRef.current();
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onDown, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onDown, true);
    };
  }, [menu]);

  /** Open or close a menu. Opened from the keyboard, focus goes to the chosen row. */
  const toggleMenu = (id: MenuId, fromKeys: boolean) => {
    if (menu === id) return closeMenu();
    setMenu(id);
    if (fromKeys) {
      requestAnimationFrame(() => {
        const rows = barRef.current?.querySelectorAll<HTMLElement>("[data-menu] [data-row]");
        if (rows?.length) ([...rows].find((r) => r.getAttribute("aria-selected") === "true") ?? rows[0]).focus();
      });
    }
  };
  const pick = (patch: TextStyle) => {
    onChange(patch);
    closeMenu();
  };
  /** Up, down, Home and End move through a menu's rows. */
  const onMenuKey = (e: React.KeyboardEvent<HTMLElement>) => {
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-row]")];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const to =
      e.key === "ArrowDown" || e.key === "ArrowRight"
        ? (at + 1) % rows.length
        : e.key === "ArrowUp" || e.key === "ArrowLeft"
          ? (at - 1 + rows.length) % rows.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? rows.length - 1
              : -1;
    if (to < 0) return;
    e.preventDefault();
    e.stopPropagation();
    rows[to]?.focus();
  };
  /** Left and right move along the toolbar (one Tab stop); Esc goes back to the text. */
  const onBarKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      focusEditText();
      return;
    }
    const tools = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-tool]:not(:disabled)")];
    const at = tools.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const to =
      e.key === "ArrowRight"
        ? (at + 1) % tools.length
        : e.key === "ArrowLeft"
          ? (at - 1 + tools.length) % tools.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? tools.length - 1
              : -1;
    if (to < 0) return;
    e.preventDefault();
    tools[to]?.focus();
  };

  const tool = { "data-tool": true, tabIndex: -1 };

  return (
    <span
      ref={barRef}
      role="toolbar"
      aria-label="Text formatting"
      aria-keyshortcuts="Alt+F10"
      {...{ [EDIT_TOOLS]: "" }}
      className="absolute z-[6] flex items-center gap-0.5 rounded-lg border border-border bg-white p-1 whitespace-nowrap"
      style={{ boxShadow: "var(--shadow-l)", ...(position ?? { bottom: "calc(100% + 26px)", left: -4 }) }}
      onMouseDown={keep}
      onKeyDown={onBarKey}
      onBlur={(e) => {
        // Keyboard focus left for somewhere other than the text: the edit is over.
        const to = e.relatedTarget;
        if (!to || e.currentTarget.contains(to) || isEditText(to)) return;
        setMenu(null);
        document.dispatchEvent(new CustomEvent(EDIT_LEAVE));
      }}
    >
      <span className="relative inline-flex shrink-0">
        <button
          type="button"
          aria-label={`Font: ${style?.font ?? (templateFont === "Font" ? "template font" : templateFont)}`}
          className={cn(BTN, "gap-1.5 pr-2 pl-2.5 text-[13px] leading-[normal] font-medium")}
          data-tool
          data-menu-button="font"
          aria-haspopup="listbox"
          aria-expanded={menu === "font"}
          tabIndex={0}
          // A click made with the keyboard has no detail.
          onClick={(e) => toggleMenu("font", e.detail === 0)}
          onKeyDown={(e) => {
            // Down opens the menu.
            if (e.key === "ArrowDown" && menu !== "font") {
              e.preventDefault();
              toggleMenu("font", true);
            }
          }}
        >
          {style?.font ?? templateFont}
          <ChevronDown size={14} strokeWidth={2} aria-hidden />
        </button>
        {menu === "font" && (
          <span
            role="listbox"
            aria-label="Font"
            data-menu
            className={cn(MENU, "min-w-[200px]")}
            style={{ boxShadow: "var(--shadow-l)" }}
            onKeyDown={onMenuKey}
          >
            <Row on={!style?.font} onPick={() => pick({ font: undefined })}>
              Template font
            </Row>
            {FONT_FAMILIES.map((f) => (
              <Row key={f} on={style?.font === f} look={{ fontFamily: fontStack(f) }} onPick={() => pick({ font: f })}>
                {f}
              </Row>
            ))}
          </span>
        )}
      </span>
      <Divider />
      <span className="inline-flex shrink-0 items-center">
        <button
          type="button"
          aria-label="Smaller text"
          className={cn(BTN, "w-7")}
          disabled={step <= -3}
          onClick={() => onChange({ sizeStep: step - 1 })}
          {...tool}
        >
          <MinusMark size={14} />
        </button>
        <span className="min-w-6 text-center text-[13px] leading-[normal] font-medium text-navy">
          {shownSize ?? (step > 0 ? `+${step}` : step < 0 ? `−${-step}` : "0")}
        </span>
        <button
          type="button"
          aria-label="Bigger text"
          className={cn(BTN, "w-7")}
          disabled={step >= 3}
          onClick={() => onChange({ sizeStep: step + 1 })}
          {...tool}
        >
          <PlusMark size={14} />
        </button>
      </span>
      <Divider />
      <button type="button" aria-label="Bold" aria-pressed={bold} className={cn(BTN, "w-8")} onClick={() => onChange({ bold: !bold })} {...tool}>
        B
      </button>
      <button type="button" aria-label="Italic" aria-pressed={italic} className={cn(BTN, "w-8")} onClick={() => onChange({ italic: !italic })} {...tool}>
        <i>I</i>
      </button>
      <button
        type="button"
        aria-label="Underline"
        aria-pressed={underline}
        className={cn(BTN, "w-8")}
        onClick={() => onChange({ underline: !underline })}
        {...tool}
      >
        <u>U</u>
      </button>
      <span className="relative inline-flex shrink-0">
        <button
          type="button"
          aria-label={`Text colour: ${TEXT_COLORS.find((c) => c.value === style?.color)?.label ?? "template colour"}`}
          className={cn(BTN, "w-8")}
          data-tool
          data-menu-button="color"
          aria-haspopup="listbox"
          aria-expanded={menu === "color"}
          tabIndex={-1}
          onClick={(e) => toggleMenu("color", e.detail === 0)}
          onKeyDown={(e) => {
            // Down opens the menu.
            if (e.key === "ArrowDown" && menu !== "color") {
              e.preventDefault();
              toggleMenu("color", true);
            }
          }}
        >
          <span className="flex flex-col items-center gap-px text-[13px] leading-[14px] font-bold">
            A
            <span className="h-[3px] w-3.5 rounded-[2px] bg-navy" style={style?.color ? { background: style.color } : undefined} />
          </span>
        </button>
        {menu === "color" && (
          <span
            role="listbox"
            aria-label="Text colour"
            data-menu
            className={cn(MENU, "min-w-[204px]")}
            style={{ boxShadow: "var(--shadow-l)" }}
            onKeyDown={onMenuKey}
          >
            <Row on={!style?.color} onPick={() => pick({ color: undefined })}>
              Template colour
            </Row>
            <span className="flex items-center gap-1 px-1.5 pt-1.5 pb-1">
              {TEXT_COLORS.map((c) => {
                const on = style?.color === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    role="option"
                    aria-selected={on}
                    aria-label={c.label}
                    title={c.label}
                    data-row
                    tabIndex={-1}
                    className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border-none bg-transparent p-0 outline-none hover:bg-cloud focus-visible:bg-cloud"
                    style={on ? { boxShadow: "inset 0 0 0 1.5px var(--cobalt)" } : undefined}
                    onClick={() => pick({ color: c.value })}
                  >
                    <span className="size-[18px] rounded-full" style={{ background: c.value }} />
                  </button>
                );
              })}
            </span>
          </span>
        )}
      </span>
      <Divider />
      {ALIGNS.map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={align === value}
          className={cn(BTN, "w-8")}
          onClick={() => onChange({ align: value })}
          {...tool}
        >
          <AlignMark align={value} />
        </button>
      ))}
    </span>
  );
}

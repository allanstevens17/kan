import type { ListColour } from "@kan/shared/constants";

// Fork addition. How each list colour is drawn, in light and dark mode.
// Class names are written out in full so Tailwind can find them.
//
// column: the list itself, a coloured cap on top and a light tint behind it.
// swatch: the dot in the list menu's colour picker.
//
// The caps follow the card table palette Allan uses in Basecamp, read from its
// stylesheet on 2026-12-31. Teal is his own addition (#008B95). Basecamp draws
// each column's tint at about half strength over the page, so the light tints
// here are that palette's pale shade mixed 60/40 with white. In dark mode the
// cap keeps its colour and the tint is the same colour at low strength over
// the dark surface.
export const listColourStyles: Record<
  ListColour,
  { column: string; swatch: string }
> = {
  yellow: {
    column: "border-[#e9b60f] bg-[#fef7dc] dark:bg-[#e9b60f]/12",
    swatch: "bg-[#e9b60f]",
  },
  orange: {
    column: "border-[#f58e02] bg-[#fff5e3] dark:bg-[#f58e02]/12",
    swatch: "bg-[#f58e02]",
  },
  red: {
    column: "border-[#fd6c44] bg-[#fff4f2] dark:bg-[#fd6c44]/12",
    swatch: "bg-[#fd6c44]",
  },
  pink: {
    column: "border-[#ef63b8] bg-[#fdf4fb] dark:bg-[#ef63b8]/12",
    swatch: "bg-[#ef63b8]",
  },
  purple: {
    column: "border-[#ae80ff] bg-[#f7f5fe] dark:bg-[#ae80ff]/12",
    swatch: "bg-[#ae80ff]",
  },
  blue: {
    column: "border-[#42a3ff] bg-[#f0f8fe] dark:bg-[#42a3ff]/12",
    swatch: "bg-[#42a3ff]",
  },
  teal: {
    column: "border-[#008b95] bg-[#ecf7f8] dark:bg-[#008b95]/20",
    swatch: "bg-[#008b95]",
  },
  green: {
    column: "border-[#56b66f] bg-[#f1faee] dark:bg-[#56b66f]/12",
    swatch: "bg-[#56b66f]",
  },
  brown: {
    column: "border-[#b59977] bg-[#faf7f2] dark:bg-[#b59977]/12",
    swatch: "bg-[#b59977]",
  },
};

// A list with no colour keeps its gray body and gets a dark gray cap, so every
// list on a board has the same outline.
const plainListColumnClass = "border-[#9a9fa2] dark:border-[#677074]";

export const listColumnClass = (colour: ListColour | null | undefined) =>
  colour ? listColourStyles[colour].column : plainListColumnClass;

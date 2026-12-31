import type { ListColour } from "@kan/shared/constants";

// Fork addition. How each list colour is drawn, in light and dark mode.
// Class names are written out in full so Tailwind can find them.
//
// column: the list itself, a coloured cap on top and a light tint behind it.
// swatch: the dot in the list menu's colour picker.
//
// The caps follow the card table palette the owner uses in Basecamp, read from its
// stylesheet on 2026-12-31. Teal is an added tenth (#008B95). Basecamp draws
// each column's tint at about half strength over the page, so the light tints
// here are that palette's pale shade mixed 60/40 with white. In dark mode the
// cap keeps its colour and the tint is the same colour at low strength, laid
// over the page colour so a board's background never shows through the list.
export const listColourStyles: Record<
  ListColour,
  { column: string; swatch: string }
> = {
  yellow: {
    column:
      "border-[#e9b60f] bg-[#fef7dc] dark:bg-dark-50 dark:bg-linear-to-b dark:from-[#e9b60f]/12 dark:to-[#e9b60f]/12",
    swatch: "bg-[#e9b60f]",
  },
  orange: {
    column:
      "border-[#f58e02] bg-[#fff5e3] dark:bg-dark-50 dark:bg-linear-to-b dark:from-[#f58e02]/12 dark:to-[#f58e02]/12",
    swatch: "bg-[#f58e02]",
  },
  red: {
    column:
      "border-[#fd6c44] bg-[#fff4f2] dark:bg-dark-50 dark:bg-linear-to-b dark:from-[#fd6c44]/12 dark:to-[#fd6c44]/12",
    swatch: "bg-[#fd6c44]",
  },
  pink: {
    column:
      "border-[#ef63b8] bg-[#fdf4fb] dark:bg-dark-50 dark:bg-linear-to-b dark:from-[#ef63b8]/12 dark:to-[#ef63b8]/12",
    swatch: "bg-[#ef63b8]",
  },
  purple: {
    column:
      "border-[#ae80ff] bg-[#f7f5fe] dark:bg-dark-50 dark:bg-linear-to-b dark:from-[#ae80ff]/12 dark:to-[#ae80ff]/12",
    swatch: "bg-[#ae80ff]",
  },
  blue: {
    column:
      "border-[#42a3ff] bg-[#f0f8fe] dark:bg-dark-50 dark:bg-linear-to-b dark:from-[#42a3ff]/12 dark:to-[#42a3ff]/12",
    swatch: "bg-[#42a3ff]",
  },
  teal: {
    column:
      "border-[#008b95] bg-[#ecf7f8] dark:bg-dark-50 dark:bg-linear-to-b dark:from-[#008b95]/20 dark:to-[#008b95]/20",
    swatch: "bg-[#008b95]",
  },
  green: {
    column:
      "border-[#56b66f] bg-[#f1faee] dark:bg-dark-50 dark:bg-linear-to-b dark:from-[#56b66f]/12 dark:to-[#56b66f]/12",
    swatch: "bg-[#56b66f]",
  },
  brown: {
    column:
      "border-[#b59977] bg-[#faf7f2] dark:bg-dark-50 dark:bg-linear-to-b dark:from-[#b59977]/12 dark:to-[#b59977]/12",
    swatch: "bg-[#b59977]",
  },
};

// A list with no colour keeps its gray body and gets a dark gray cap, so every
// list on a board has the same outline.
const plainListColumnClass = "border-[#9a9fa2] dark:border-[#677074]";

export const listColumnClass = (colour: ListColour | null | undefined) =>
  colour ? listColourStyles[colour].column : plainListColumnClass;

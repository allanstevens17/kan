import type { ListColour } from "@kan/shared/constants";

// Fork addition. How each list colour is drawn, in light and dark mode.
// Class names are written out in full so Tailwind can find them.
//
// column: the list itself, a coloured cap on top and a light tint behind it.
// swatch: the dot in the list menu's colour picker.
export const listColourStyles: Record<
  ListColour,
  { column: string; swatch: string }
> = {
  yellow: {
    column:
      "border-yellow-400 bg-yellow-50 dark:border-yellow-500/80 dark:bg-yellow-400/10",
    swatch: "bg-yellow-400",
  },
  orange: {
    column:
      "border-orange-400 bg-orange-50 dark:border-orange-500/80 dark:bg-orange-400/10",
    swatch: "bg-orange-400",
  },
  red: {
    column:
      "border-red-400 bg-red-50 dark:border-red-500/80 dark:bg-red-400/10",
    swatch: "bg-red-400",
  },
  pink: {
    column:
      "border-pink-400 bg-pink-50 dark:border-pink-500/80 dark:bg-pink-400/10",
    swatch: "bg-pink-400",
  },
  purple: {
    column:
      "border-violet-400 bg-violet-50 dark:border-violet-500/80 dark:bg-violet-400/10",
    swatch: "bg-violet-400",
  },
  blue: {
    column:
      "border-blue-400 bg-blue-50 dark:border-blue-500/80 dark:bg-blue-400/10",
    swatch: "bg-blue-400",
  },
  green: {
    column:
      "border-green-500 bg-green-50 dark:border-green-500/80 dark:bg-green-400/10",
    swatch: "bg-green-500",
  },
  brown: {
    column:
      "border-[#b5957b] bg-[#f7f1ec] dark:border-[#b5957b]/80 dark:bg-[#b5957b]/10",
    swatch: "bg-[#b5957b]",
  },
};

// Every list has the same cap height, so coloured and plain lists line up.
export const listColumnClass = (colour: ListColour | null | undefined) =>
  colour ? listColourStyles[colour].column : "border-transparent";
